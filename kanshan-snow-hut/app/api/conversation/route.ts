import { randomUUID } from "node:crypto";
import { GET as getAgentConversation, POST as sendAgentConversation } from "@/lib/agent-conversation";
import { attachSessionHeaders, getAnonymousSession } from "@/lib/anonymous-session";
import { apiFailure, apiSuccess, isRecord, readJson } from "@/lib/api-response";
import { store } from "@/lib/store-instance.mjs";
import type { ConversationTurn } from "@/lib/store.mjs";
import { requestZhidaContent, UpstreamRateLimitError, ZhidaClientError } from "@/lib/zhida";
import { answerWithZhihu, practiceReplyGuidance, type AnswerStage } from "@/lib/conversation-knowledge";
import { conversationIdPattern, maxInputLength, contextTurnLimit, conversationPrompt, suggestActions } from "@/lib/conversation";

function notFound() {
  return apiFailure("CONVERSATION_NOT_FOUND", "找不到这段对话，可以开始新对话。", 404);
}

function turnResponse(turn: ConversationTurn, conversationId: string | undefined, content: string) {
  const expectedId = turn.startsConversation ? undefined : turn.conversationId;
  if (expectedId !== conversationId || turn.userMessage.content !== content) {
    return apiFailure("REQUEST_CONFLICT", "requestId 已用于另一条消息。", 409);
  }
  return apiSuccess({
    conversationId: turn.conversationId,
    requestId: turn.requestId,
    userMessage: { ...turn.userMessage, requestId: turn.requestId },
    assistantMessage: turn.assistantMessage,
    ...(turn.assistantMessage.suggestedActions && { suggestedActions: turn.assistantMessage.suggestedActions }),
  });
}

export function GET(request: Request) {
  if (process.env.KANSHAN_AGENT_ENABLED === "true") return getAgentConversation(request);
  const session = getAnonymousSession(request);
  const conversationId = new URL(request.url).searchParams.get("id");
  if (conversationId === null) {
    return attachSessionHeaders(apiSuccess({ conversationId: null, messages: [] }), session);
  }
  const turns = conversationIdPattern.test(conversationId)
    ? store.listConversationTurns(session.id, conversationId)
    : [];
  const response = turns.length
    ? apiSuccess({ conversationId, messages: turns.flatMap(turn => [turn.userMessage, turn.assistantMessage]) })
    : notFound();
  return attachSessionHeaders(response, session);
}

async function sendMessage(request: Request, sessionId: string, onDelta?: (text: string) => void, onStage?: (stage: AnswerStage) => void, signal = request.signal) {
  const body = await readJson(request);
  if (!isRecord(body)) return apiFailure("BAD_REQUEST", "请求内容必须是 JSON 对象。");

  const content = typeof body.content === "string" ? body.content.trim() : "";
  const requestId = typeof body.requestId === "string" ? body.requestId.trim() : "";
  const { conversationId } = body;
  if (!content || content.length > maxInputLength) {
    return apiFailure("BAD_REQUEST", "content 必须是 1–2000 个字符的文字。");
  }
  if (!requestId || requestId.length > 128) {
    return apiFailure("BAD_REQUEST", "requestId 必须是 1–128 个字符的字符串。");
  }
  if (conversationId !== undefined &&
    (typeof conversationId !== "string" || !conversationIdPattern.test(conversationId))) {
    return apiFailure("BAD_REQUEST", "conversationId 格式无效。");
  }

  try {
    const existing = store.getConversationTurn(sessionId, requestId);
    if (existing) return turnResponse(existing, conversationId, content);

    const history = conversationId
      ? store.listConversationTurns(sessionId, conversationId, contextTurnLimit)
      : [];
    if (conversationId && !history.length) return notFound();

    const userMessage = { messageId: randomUUID(), role: "user" as const, content, createdAt: new Date().toISOString() };
    const context = history.flatMap(turn => [turn.userMessage, turn.assistantMessage])
      .map(({ role, content }) => ({ role, content: content.slice(0, maxInputLength) }));
    const messages = [...context, { role: "user" as const, content }];
    let practice = null;
    if (body.practiceId !== undefined) {
      if (typeof body.practiceId !== "string" || body.practiceId.length > 128) return apiFailure("BAD_REQUEST", "practiceId 无效。");
      const linked = store.getNotebookItem(sessionId, "practice", body.practiceId);
      if (!linked) return apiFailure("PRACTICE_NOT_FOUND", "找不到关联实践。", 404);
      if (linked.status === "active" || linked.status === "paused") practice = { title: linked.title, action: linked.action };
    }
    const answerSignal = body.useZhihuKnowledge === true
      ? AbortSignal.any([signal, AbortSignal.timeout(42_000)]) : signal;
    const knowledge = body.useZhihuKnowledge === true
      ? await answerWithZhihu(messages, answerSignal, requestId, onDelta, onStage, history.at(-1)?.assistantMessage)
      : undefined;
    const { answer, ...metadata } = knowledge ?? {};
    let reply = answer;
    if (!reply) {
      onStage?.("writing");
      const prompt = knowledge
        ? { ...conversationPrompt, content: `${conversationPrompt.content}\n${practiceReplyGuidance(knowledge.practiceDecision)}` }
        : conversationPrompt;
      reply = await requestZhidaContent([prompt, ...messages], {
        onDelta, signal: answerSignal, call: { requestId, stage: "answer" },
      });
    }
    // Run optional generation only after the reply succeeds so a 429 prevents another model call.
    signal.throwIfAborted();
    const suggestedActions = body.includeSuggestedActions === true
      ? await suggestActions(messages, practice, signal, requestId)
      : undefined;
    signal.throwIfAborted();
    const saved = store.appendConversationTurn({
      sessionId,
      previousMessageId: history.at(-1)?.assistantMessage.messageId ?? null,
      turn: {
        conversationId: conversationId ?? `conv_${randomUUID()}`,
        requestId,
        startsConversation: conversationId === undefined,
        userMessage,
        assistantMessage: {
          messageId: randomUUID(),
          role: "assistant",
          content: reply.trim(),
          ...metadata,
          createdAt: new Date().toISOString(),
          ...(suggestedActions && { suggestedActions }),
        },
      },
    });
    return turnResponse(saved, conversationId, content);
  } catch (error) {
    if (error instanceof UpstreamRateLimitError) {
      return apiFailure(error.code, error.message, error.status, error.retryAfterSeconds);
    }
    if (error instanceof ZhidaClientError) return apiFailure(error.code, error.message, error.status);
    if (isRecord(error) && error.code === "CONVERSATION_CHANGED") {
      return apiFailure("CONVERSATION_CHANGED", "对话已有新的回复，请刷新对话后重试。", 409);
    }
    return apiFailure("SERVER_ERROR", "暂时无法完成回复，请稍后重试。", 500);
  }
}

export async function POST(request: Request) {
  if (process.env.KANSHAN_AGENT_ENABLED === "true") {
    const mode = await readJson(request.clone());
    if (isRecord(mode) && mode.useZhihuKnowledge !== true && mode.includeSuggestedActions !== true) {
      return sendAgentConversation(request);
    }
  }
  const session = getAnonymousSession(request);
  const accept = request.headers.get("Accept") ?? "";
  const sse = accept.includes("text/event-stream");
  if (!sse && !accept.includes("application/x-ndjson")) {
    return attachSessionHeaders(await sendMessage(request, session.id), session);
  }
  const encoder = new TextEncoder();
  let cancelled = false;
  const abort = new AbortController();
  const signal = AbortSignal.any([request.signal, abort.signal]);
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const write = (type: string, frame: object) => {
        if (cancelled) return;
        const payload = JSON.stringify({ type, ...frame });
        controller.enqueue(encoder.encode(sse ? `event: ${type}\ndata: ${payload}\n\n` : payload + "\n"));
      };
      let preview = "";
      void sendMessage(request, session.id, delta => {
        preview += delta;
        if (sse) write("delta", { delta });
        else write("preview", { text: preview });
      }, stage => write("stage", { stage }), signal).then(async response => {
        const envelope = await response.json();
        write(sse ? (response.ok ? "done" : "error") : "final", { status: response.status, envelope,
          ...(sse && response.ok ? envelope.data : {}) });
      }).catch(() => write(sse ? "error" : "final", {
        status: 500, envelope: { ok: false, data: null, error: { code: "SERVER_ERROR", message: "回复中断，请重试。" } },
      })).finally(() => { if (!cancelled) controller.close(); });
    },
    cancel() { cancelled = true; abort.abort(); },
  });
  return attachSessionHeaders(new Response(stream, {
    headers: { "Content-Type": sse ? "text/event-stream; charset=utf-8" : "application/x-ndjson; charset=utf-8",
      "X-Accel-Buffering": "no" },
  }), session);
}

import { decideTurn, initialHarness } from "@/lib/agent-harness";
import { createHash, randomUUID } from "node:crypto";
import { CardModelError } from "@/lib/card-model";
import { conversationModelContent, extractAgentMemories, runAgent, summarizeAgentHistory } from "@/lib/agent";
import { attachSessionHeaders, getAnonymousSession } from "@/lib/anonymous-session";
import { apiFailure, apiSuccess, isRecord, readJson } from "@/lib/api-response";
import { store } from "@/lib/store-instance.mjs";
import type { ConversationMessage, ConversationTurn } from "@/lib/store.mjs";
import { requestZhidaContent, ZhidaClientError } from "@/lib/zhida";
import type { ZhidaMessage } from "@/lib/zhida";

const conversationIdPattern = /^conv_[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const maxInputLength = 2_000;
const contextTurnLimit = 6;
const conversationPrompt: ZhidaMessage = {
  role: "system",
  content:
    "你是看山雪屋里的刘看山。用自然、简洁的中文接住用户正在聊的话题，参考已有对话。可以闲聊、讨论好奇的问题，也可以在用户主动求助时给出适当的帮助。沿着用户的语气和话题交流，允许用户改话题。避免把每次交流都变成行动计划、目标确认、实践汇报或保存提示。当前只有自然交流，不调用工具，不声称已经搜索知乎，不编造知乎来源或链接。只输出给用户看的回复正文。",
};

function notFound() {
  return apiFailure("CONVERSATION_NOT_FOUND", "找不到这段对话，可以开始新对话。", 404);
}

function turnResponse(sessionId: string, turn: ConversationTurn, conversationId: string | undefined, content: string, debug?: object) {
  const expectedId = turn.startsConversation ? undefined : turn.conversationId;
  if (expectedId !== conversationId || turn.userMessage.content !== content) {
    return apiFailure("REQUEST_CONFLICT", "requestId 已用于另一条消息。", 409);
  }
  return apiSuccess({
    conversationId: turn.conversationId,
    requestId: turn.requestId,
    userMessage: turn.userMessage,
    assistantMessage: turn.assistantMessage,
    ...(process.env.KANSHAN_AGENT_ENABLED === "true" ? { harness: store.getHarness(sessionId, turn.conversationId) ?? initialHarness } : {}),
    ...(debug ? { debug } : {}),
  });
}

export function GET(request: Request) {
  const session = getAnonymousSession(request);
  const conversationId = new URL(request.url).searchParams.get("id");
  if (conversationId === null) {
    return attachSessionHeaders(apiSuccess({ conversationId: null, messages: [] }), session);
  }
  const turns = conversationIdPattern.test(conversationId)
    ? store.listConversationTurns(session.id, conversationId)
    : [];
  const response = turns.length
    ? apiSuccess({ conversationId, messages: turns.flatMap(turn => [turn.userMessage, turn.assistantMessage]),
      ...(process.env.KANSHAN_AGENT_ENABLED === "true" ? { harness: store.getHarness(session.id, conversationId) ?? initialHarness } : {}) })
    : notFound();
  return attachSessionHeaders(response, session);
}

async function sendMessage(request: Request, sessionId: string, preview?: (text: string) => void) {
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
    if (existing) return turnResponse(sessionId, existing, conversationId, content);

    const history = conversationId
      ? store.listConversationTurns(sessionId, conversationId, contextTurnLimit)
      : [];
    if (conversationId && !history.length) return notFound();

    const agentEnabled = process.env.KANSHAN_AGENT_ENABLED === "true";
    let userMessage: ConversationMessage<"user"> = { messageId: randomUUID(), role: "user", content, createdAt: new Date().toISOString() };
    if (agentEnabled) {
      const staged = store.stageAgentMessage(sessionId, requestId, conversationId, userMessage);
      if ("completed" in staged) return turnResponse(sessionId, staged.completed, conversationId, content);
      userMessage = staged.pending;
    }
    const context = history.flatMap(turn => [turn.userMessage, turn.assistantMessage])
      .map(message => ({ role: message.role, content: conversationModelContent(message).slice(0, maxInputLength) }));
    const summary = agentEnabled && conversationId ? store.getAgentSummary(sessionId, conversationId) : null;
    const memoryEpoch = agentEnabled ? store.getAgentMemoryEpoch(sessionId) : 0;
    const signal = AbortSignal.timeout(27_000);
    const memories = agentEnabled ? store.listAgentMemories(sessionId, 12) : [];
    const harness = (conversationId && store.getHarness(sessionId, conversationId)) || initialHarness;
    const previousReply = history.at(-1)?.assistantMessage.content;
    const currentPlan = conversationId && harness.version
      ? store.getPlanVersion(sessionId, conversationId, harness.version.versionId)?.plan : undefined;
    const deferPlan = agentEnabled && harness.phase === "PROPOSAL" && content === "先聊聊";
    const agent = agentEnabled && !deferPlan
      ? await runAgent({
        context: context.slice(-10), content,
        memories, harness, currentPlan, previousReply,
        summary: summary?.data ?? null,
      }, signal, preview)
      : null;
    const assistantMessageId = randomUUID();
    const decision = agent || deferPlan ? decideTurn({
      state: harness, content, userMessageId: userMessage.messageId, versionId: assistantMessageId,
      action: agent?.action ?? "reply", suggestedFacts: agent?.suggestedFacts ?? [], plan: agent?.plan, currentPlan, previousReply,
    }) : undefined;
    let answer = deferPlan ? "好，我们先聊聊。"
      : agent?.answer ?? await requestZhidaContent([conversationPrompt, ...context, { role: "user", content }]);
    if (decision?.blocked === "PROPOSAL_NOT_ALLOWED") {
      answer = agent?.discoveryReply || (decision.state.facts.constraint
        ? "你觉得从多大的调整开始，会比较容易接受？"
        : "平时最容易卡在哪儿？");
    } else if (decision?.blocked === "USER_DECLINED") {
      answer = "好，我们先聊聊。";
    } else if (decision?.blocked) {
      answer = "计划未更新。你可以继续聊天或明确说明想要的调整。";
    } else if (decision?.actual === "propose_plan" && agent?.action !== "propose_plan") {
      answer += "\n\n要不要一起定一个这几天可以试的小计划？";
    }
    const saved = store.appendConversationTurn({
      sessionId,
      agent: agentEnabled,
      harness: decision?.state,
      previousMessageId: history.at(-1)?.assistantMessage.messageId ?? null,
      turn: {
        conversationId: conversationId ?? `conv_${randomUUID()}`,
        requestId,
        startsConversation: conversationId === undefined,
        userMessage,
        assistantMessage: {
          messageId: assistantMessageId,
          role: "assistant",
          content: answer.trim(),
          ...(decision ? { sources: decision.blocked ? [] : agent?.sources ?? [], harnessAction: decision.actual } : {}),
          ...(decision?.plan && decision.state.version ? { plan: decision.plan, planVersion: decision.state.version } : {}),
          createdAt: new Date().toISOString(),
        },
      },
    });
    let debug;
    if (agent && saved.assistantMessage.messageId === assistantMessageId) {
      let memoryUpdates: ReturnType<typeof store.saveAgentMemories> = [];
      let memoryUpdateFailed = false;
      let summaryStatus = "not_due";
      let modelMs = agent.modelMs;
      const enrichmentSignal = AbortSignal.any([signal, AbortSignal.timeout(8_000)]);
      await Promise.all([
        (async () => {
          try {
            const start = performance.now();
            const changes = await extractAgentMemories(content, memories, agent.memoryContext, enrichmentSignal)
              .finally(() => { modelMs += Math.round(performance.now() - start); });
            memoryUpdates = store.saveAgentMemories(sessionId, requestId, userMessage.messageId, memoryEpoch, changes);
          } catch {
            memoryUpdateFailed = true;
            console.warn("Agent memory update failed");
          }
        })(),
        (async () => {
          try {
            const lastPosition = summary?.throughPosition ?? 0;
            const work = store.getAgentSummaryWork(sessionId, saved.conversationId, lastPosition);
            if (work.length < (summary ? 2 : 4)) return;
            const start = performance.now();
            const nextSummary = await summarizeAgentHistory(summary?.data ?? null, work, enrichmentSignal)
              .finally(() => { modelMs += Math.round(performance.now() - start); });
            const updated = store.saveAgentSummary(sessionId, saved.conversationId, work[work.length - 1].position, lastPosition, nextSummary);
            summaryStatus = updated ? "updated" : "superseded";
          } catch {
            summaryStatus = "failed";
            console.warn("Agent summary update failed");
          }
        })(),
      ]);
      if (process.env.NODE_ENV === "development" && request.headers.get("x-kanshan-agent-debug") === "1") {
        debug = {
          userLabel: createHash("sha256").update(sessionId).digest("hex").slice(0, 12),
          conversationId: saved.conversationId,
          requestId,
          phase: harness.phase,
          nextPhase: decision?.state.phase,
          proposedAction: agent.action,
          executedAction: decision?.actual,
          blockReason: decision?.blocked,
          version: decision?.state.version,
          retrieval: agent.retrieval,
          retrievedSources: agent.retrievedSources.map(source => ({ sourceId: source.sourceId })),
          memoriesRead: agent.selectedMemories.map(memory => ({
            id: memories[memory.number - 1]?.id, type: memory.type,
          })),
          memoryUpdates: memoryUpdates.map(({ id, type }) => ({ id, type })),
          memoryUpdateFailed,
          summaryStatus,
          modelMs,
        };
      }
    }
    return turnResponse(sessionId, saved, conversationId, content, debug);
  } catch (error) {
    if (error instanceof CardModelError) {
      const message = error.code === "AUTH_REQUIRED" ? "Agent 模型凭据缺失或未获授权。"
        : error.status === 504 ? "Agent 模型响应超时，请重试。" : "Agent 模型暂时不可用，请检查后端配置或重试。";
      return apiFailure(error.code, message, error.status);
    }
    if (error instanceof ZhidaClientError) {
      if (process.env.NODE_ENV === "development" && error.status === 502) {
        console.warn("Agent reply rejected", { conversationId, requestId, code: error.code });
      }
      return apiFailure(error.code, error.message, error.status);
    }
    if (isRecord(error) && error.code === "REQUEST_CONFLICT") {
      return apiFailure("REQUEST_CONFLICT", "requestId 已用于另一条消息。", 409);
    }
    if (isRecord(error) && error.code === "CONVERSATION_CHANGED") {
      return apiFailure("CONVERSATION_CHANGED", "对话已有新的回复，请刷新对话后重试。", 409);
    }
    return apiFailure("SERVER_ERROR", "暂时无法完成回复，请稍后重试。", 500);
  }
}

export async function POST(request: Request) {
  const session = getAnonymousSession(request);
  if (request.headers.get("Accept") !== "application/x-ndjson") {
    return attachSessionHeaders(await sendMessage(request, session.id), session);
  }
  const encoder = new TextEncoder();
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const write = (event: object) => {
        if (!cancelled) controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      };
      void sendMessage(request, session.id, text => write({ type: "preview", text }))
        .then(async response => write({ type: "final", status: response.status, envelope: await response.json() }))
        .catch(() => write({ type: "final", status: 500, envelope: { ok: false, error: { code: "SERVER_ERROR", message: "回复中断，请重试。" } } }))
        .finally(() => { if (!cancelled) controller.close(); });
    },
    cancel() { cancelled = true; },
  });
  return attachSessionHeaders(new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "X-Accel-Buffering": "no" },
  }), session);
}

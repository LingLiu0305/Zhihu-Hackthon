import { randomUUID } from "node:crypto";
import { attachSessionHeaders, getAnonymousSession } from "@/lib/anonymous-session";
import { apiFailure, apiSuccess, isRecord, readJson } from "@/lib/api-response";
import { store } from "@/lib/store-instance.mjs";
import type { ConversationTurn } from "@/lib/store.mjs";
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

function turnResponse(turn: ConversationTurn, conversationId: string | undefined, content: string) {
  const expectedId = turn.startsConversation ? undefined : turn.conversationId;
  if (expectedId !== conversationId || turn.userMessage.content !== content) {
    return apiFailure("REQUEST_CONFLICT", "requestId 已用于另一条消息。", 409);
  }
  return apiSuccess({
    conversationId: turn.conversationId,
    requestId: turn.requestId,
    userMessage: turn.userMessage,
    assistantMessage: turn.assistantMessage,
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
    ? apiSuccess({ conversationId, messages: turns.flatMap(turn => [turn.userMessage, turn.assistantMessage]) })
    : notFound();
  return attachSessionHeaders(response, session);
}

async function sendMessage(request: Request, sessionId: string) {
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
    const answer = await requestZhidaContent([conversationPrompt, ...context, { role: "user", content }]);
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
          content: answer.trim(),
          createdAt: new Date().toISOString(),
        },
      },
    });
    return turnResponse(saved, conversationId, content);
  } catch (error) {
    if (error instanceof ZhidaClientError) return apiFailure(error.code, error.message, error.status);
    if (isRecord(error) && error.code === "CONVERSATION_CHANGED") {
      return apiFailure("CONVERSATION_CHANGED", "对话已有新的回复，请刷新对话后重试。", 409);
    }
    return apiFailure("SERVER_ERROR", "暂时无法完成回复，请稍后重试。", 500);
  }
}

export async function POST(request: Request) {
  const session = getAnonymousSession(request);
  return attachSessionHeaders(await sendMessage(request, session.id), session);
}

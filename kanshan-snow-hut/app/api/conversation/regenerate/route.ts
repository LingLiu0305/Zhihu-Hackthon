import { randomUUID } from "node:crypto";
import { attachSessionHeaders, getAnonymousSession } from "@/lib/anonymous-session";
import { apiFailure, apiSuccess, isRecord, readJson } from "@/lib/api-response";
import { contextTurnLimit, conversationIdPattern, conversationPrompt } from "@/lib/conversation";
import { store } from "@/lib/store-instance.mjs";
import { requestZhidaContent, ZhidaClientError } from "@/lib/zhida";

export async function POST(request: Request) {
  const session = getAnonymousSession(request);
  const respond = (response: Response) => attachSessionHeaders(response, session);
  const body = await readJson(request);
  if (!isRecord(body) || typeof body.conversationId !== "string" || !conversationIdPattern.test(body.conversationId) ||
    typeof body.requestId !== "string" || !body.requestId.trim() || body.requestId.length > 128) {
    return respond(apiFailure("BAD_REQUEST", "请选择对话并提供 requestId。"));
  }

  const { conversationId } = body;
  const requestId = body.requestId.trim();
  const existing = store.getRegeneration(session.id, requestId);
  if (existing) return respond(existing.conversationId === conversationId
    ? apiSuccess(existing) : apiFailure("REQUEST_CONFLICT", "requestId 已用于另一段对话。", 409));
  const history = store.listConversationTurns(session.id, conversationId, contextTurnLimit);
  const latest = history.pop();
  if (!latest) return respond(apiFailure("CONVERSATION_NOT_FOUND", "找不到这段对话。", 404));
  try {
    const context = history.flatMap(turn => [turn.userMessage, turn.assistantMessage])
      .map(({ role, content }) => ({ role, content }));
    const answer = await requestZhidaContent([
      conversationPrompt, ...context, { role: "user", content: latest.userMessage.content },
    ]);
    return respond(apiSuccess(store.replaceConversationReply(session.id, requestId, {
      ...latest, requestId, assistantMessage: {
        messageId: randomUUID(), role: "assistant", content: answer.trim(), createdAt: new Date().toISOString(),
      },
    }, latest.assistantMessage.messageId)));
  } catch (error) {
    if (error instanceof ZhidaClientError) return respond(apiFailure(error.code, error.message, error.status));
    if (isRecord(error) && (error.code === "CONVERSATION_CHANGED" || error.code === "REQUEST_CONFLICT")) {
      return respond(apiFailure(error.code, String(error.message), 409));
    }
    return respond(apiFailure("SERVER_ERROR", "暂时无法重新生成，请稍后重试。", 500));
  }
}

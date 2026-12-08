import { randomUUID } from "node:crypto";
import { apiSuccess } from "@/lib/api-response";
import { objectBody, RouteError, sessionRoute, textField } from "@/lib/session-route";
import { store } from "@/lib/store-instance.mjs";

export function GET(request: Request) {
  return sessionRoute(request, sessionId => {
    const status = new URL(request.url).searchParams.get("status") ?? "all";
    if (!["all", "recorded", "pending", "archived"].includes(status)) throw new RouteError("问题状态无效。");
    return apiSuccess({ questions: store.listNotebookItems(sessionId, "question").filter(question =>
      status === "all" || question.status === status) });
  });
}

export function POST(request: Request) {
  return sessionRoute(request, async sessionId => {
    const body = await objectBody(request);
    const text = textField(body.text, "text", 500);
    const id = body.id === undefined ? `q_${randomUUID()}` : textField(body.id, "id", 128);
    const status = body.status ?? "recorded";
    if (status !== "recorded" && status !== "pending") throw new RouteError("新问题状态无效。");
    const originMessage = body.originMessage === undefined ? "" : textField(body.originMessage, "originMessage", 2000, true);
    const conversationId = body.conversationId == null ? null : textField(body.conversationId, "conversationId", 128);
    const linkedPracticeId = body.linkedPracticeId == null ? null : textField(body.linkedPracticeId, "linkedPracticeId", 128);
    if (conversationId && !store.listConversationTurns(sessionId, conversationId, 1).length) {
      throw new RouteError("找不到关联对话。", 404, "CONVERSATION_NOT_FOUND");
    }
    if (linkedPracticeId && !store.getNotebookItem(sessionId, "practice", linkedPracticeId)) {
      throw new RouteError("找不到关联实践。", 404, "PRACTICE_NOT_FOUND");
    }
    const result = store.changeNotebookItem(sessionId, "question", id, current => {
      if (current) {
        if (current.text !== text) throw new RouteError("该问题 ID 已使用。", 409, "REQUEST_CONFLICT");
        return { item: current };
      }
      return { item: { id, text, status, originMessage, conversationId, linkedPracticeId, createdAt: Date.now() } };
    });
    return apiSuccess({ question: result?.item });
  });
}

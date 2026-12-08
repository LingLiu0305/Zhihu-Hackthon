import { apiSuccess } from "@/lib/api-response";
import { objectBody, RouteError, sessionRoute, textField } from "@/lib/session-route";
import { store } from "@/lib/store-instance.mjs";

export function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return sessionRoute(request, async sessionId => {
    const id = textField((await params).id, "id", 128);
    const body = await objectBody(request);
    const patch: Record<string, unknown> = {};
    if (body.text !== undefined) patch.text = textField(body.text, "text", 500);
    if (body.status !== undefined) {
      if (body.status !== "recorded" && body.status !== "archived") throw new RouteError("问题状态无效。");
      patch.status = body.status;
    }
    if (body.linkedPracticeId !== undefined) {
      const practiceId = body.linkedPracticeId === null ? null : textField(body.linkedPracticeId, "linkedPracticeId", 128);
      if (practiceId && !store.getNotebookItem(sessionId, "practice", practiceId)) {
        throw new RouteError("找不到关联实践。", 404, "PRACTICE_NOT_FOUND");
      }
      patch.linkedPracticeId = practiceId;
    }
    if (!Object.keys(patch).length) throw new RouteError("请选择要修改的问题字段。");
    const result = store.changeNotebookItem(sessionId, "question", id, current => current ? { item: { ...current, ...patch } } : undefined);
    if (!result) throw new RouteError("找不到这个问题。", 404, "QUESTION_NOT_FOUND");
    return apiSuccess({ question: result.item });
  });
}

import { apiSuccess } from "@/lib/api-response";
import { experienceHistory } from "@/lib/experiences";
import { objectBody, RouteError, sessionRoute, textField } from "@/lib/session-route";
import { store } from "@/lib/store-instance.mjs";

export function PATCH(request: Request, { params }: { params: Promise<{ cardId: string }> }) {
  return sessionRoute(request, async sessionId => {
    const id = textField((await params).cardId, "cardId", 256);
    const body = await objectBody(request);
    const patch: Record<string, boolean> = {};
    for (const key of ["seen", "hidden"]) {
      if (body[key] === undefined) continue;
      if (typeof body[key] !== "boolean") throw new RouteError(`${key} 必须是布尔值。`);
      patch[key] = body[key];
    }
    if (!Object.keys(patch).length) throw new RouteError("请选择更新已读或隐藏状态。");
    const card = experienceHistory(sessionId).cards.find(item => item.id === id);
    if (!card) throw new RouteError("找不到这张经验卡。", 404, "EXPERIENCE_NOT_FOUND");
    const updated = store.changeNotebookItem(sessionId, "experience", id, current =>
      ({ item: { id, seen: card.seen, hidden: card.hidden, ...current, ...patch } }));
    return apiSuccess({ card: { ...card, ...updated?.item } });
  });
}

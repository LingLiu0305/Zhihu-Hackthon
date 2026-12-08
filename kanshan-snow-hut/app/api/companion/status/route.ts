import { apiSuccess } from "@/lib/api-response";
import { experienceHistory } from "@/lib/experiences";
import { sessionRoute } from "@/lib/session-route";
import { store } from "@/lib/store-instance.mjs";

const day = 86_400_000;

export function GET(request: Request) {
  return sessionRoute(request, sessionId => {
    const practices = store.listNotebookItems(sessionId, "practice").filter(item => item.status === "active");
    const { cards } = experienceHistory(sessionId);
    const unread = cards.filter(card => !card.demo && !card.seen && !card.hidden).length;
    const greetings = [];
    if (practices.length) greetings.push(`「${practices[0].title}」最近试得怎么样？`);
    if (unread) greetings.push(`背包里有 ${unread} 条新经验，有空可以看看。`);
    const now = Date.now();
    const due = practices.find(item => {
      const record = Array.isArray(item.records) ? item.records.at(-1) : null;
      const lastActivity = Math.max(Number(item.startedAt ?? 0), Number(item.resumedAt ?? 0), record ? Date.parse(record.time) : 0);
      return lastActivity > 0 && now - lastActivity >= 3 * day && Number(item.careDeferredUntil ?? 0) <= now;
    });
    return apiSuccess({ greetings, carePrompt: due ? {
      practiceId: due.id, message: `「${due.title}」三天没记新感受了。最近是太忙，还是想调整一下做法？`,
    } : null });
  });
}

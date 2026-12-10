import { apiFailure, apiSuccess } from "@/lib/api-response";
import { attachSessionHeaders, getAnonymousSession } from "@/lib/anonymous-session";
import { store } from "@/lib/store-instance.mjs";

export async function GET(request: Request) {
  const session = getAnonymousSession(request);
  const exploreId = new URL(request.url).searchParams.get("id");
  if (!exploreId) {
    return attachSessionHeaders(apiFailure("BAD_REQUEST", "缺少检索任务 id。", 400), session);
  }

  const record = store.getExploration(session.id, exploreId);
  if (!record) {
    return attachSessionHeaders(apiFailure("INVALID_EXPLORE_ID", "检索任务不存在或已失效，请重新开始。", 400), session);
  }

  return attachSessionHeaders(apiSuccess({
    status: record.status,
    location: record.status === "exploring" ? "经验森林" : "雪屋",
    currentTask:
      record.status === "error"
        ? "知乎检索失败"
        : record.status === "exploring"
          ? "正在搜索知乎相关经验"
          : record.cardsFound > 0
            ? `知乎检索完成，找到 ${record.cardsFound} 条真实结果。`
            : "知乎检索完成，暂未找到相关结果。",
    cardsFound: record.cardsFound,
    cards: record.cards,
    cardMode: record.cardMode,
    createdAt: record.createdAt,
    goal: record.goal,
    originalAnswerUrl: record.originalAnswerUrl,
    ...(record.status === "error" ? { message: record.message } : {}),
  }), session);
}

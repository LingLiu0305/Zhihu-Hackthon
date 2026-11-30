import { apiFailure, apiSuccess } from "@/lib/api-response";
import { demoStore } from "@/lib/demo-store";

export async function GET(request: Request) {
  const exploreId = new URL(request.url).searchParams.get("id");
  if (!exploreId) {
    return apiFailure("BAD_REQUEST", "缺少检索任务 id。", 400);
  }

  const record = demoStore.explorations.get(exploreId);
  if (!record) {
    return apiFailure("BAD_REQUEST", "检索任务不存在或已失效，请重新开始。", 400);
  }

  return apiSuccess({
    status: "returned",
    location: "经验森林",
    currentTask: "演示模式：未执行实时知乎检索，已准备熬夜主题演示卡。",
    cardsFound: 0,
    cards: record.cards,
  });
}

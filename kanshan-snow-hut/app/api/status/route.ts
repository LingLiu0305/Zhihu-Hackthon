import { apiFailure, apiSuccess } from "@/lib/api-response";
import { demoStore } from "@/lib/demo-store";

export async function GET(request: Request) {
  const exploreId = new URL(request.url).searchParams.get("id");
  if (!exploreId) {
    return apiFailure("BAD_REQUEST", "缺少检索任务 id。", 400);
  }

  const record = demoStore.explorations.get(exploreId);
  if (!record) {
    return apiSuccess({
      status: "error",
      location: "经验森林",
      currentTask: "检索任务不可用",
      cardsFound: 0,
      message: "没有找到这次检索任务，请重新开始。",
    });
  }

  return apiSuccess({
    status: "returned",
    location: "经验森林",
    currentTask: "演示卡已准备好；本次没有执行实时知乎检索。",
    cardsFound: 0,
    cards: record.cards,
  });
}

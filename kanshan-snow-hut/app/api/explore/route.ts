import { randomUUID } from "node:crypto";
import {
  apiFailure,
  apiSuccess,
  isRecord,
  readJson,
} from "@/lib/api-response";
import type { ExploreRecord, SharedGoal } from "@/lib/demo-store";
import { demoStore } from "@/lib/demo-store";

function makeDemoCards() {
  return [
    {
      id: "demo-fox-device-boundary",
      title: "睡前把常刷的设备一起收好",
      summary: "手机移开后仍可能换平板继续刷；睡前边界需要覆盖常用的娱乐设备。",
      condition: "演示建议，适用于移开手机后改用其他设备继续浏览的情况。",
      reason: "把替代设备也纳入同一个睡前约定。",
      sourceUrl: null,
      demo: true,
    },
    {
      id: "demo-fox-homework-cutoff",
      title: "给作业安排明确的收尾步骤",
      summary: "到预定收尾时间后记下未完成项和下一步，再合上电脑。",
      condition: "演示建议，适用于作业或工作持续挤占睡眠时间的情况。",
      reason: "让未完成任务有明确的续接点，便于结束当晚工作。",
      sourceUrl: null,
      demo: true,
    },
  ];
}

export async function POST(request: Request) {
  const body = await readJson(request);

  if (!isRecord(body) || !isRecord(body.goal)) {
    return apiFailure("BAD_REQUEST", "goal 必须是目标对象。", 400);
  }

  const { question, intent } = body.goal;
  if (
    typeof question !== "string" ||
    !question.trim() ||
    typeof intent !== "string" ||
    !intent.trim()
  ) {
    return apiFailure(
      "BAD_REQUEST",
      "goal.question 和 goal.intent 必须是非空字符串。",
      400,
    );
  }

  const goal: SharedGoal = { question: question.trim(), intent: intent.trim() };
  const exploreId = `exp_${randomUUID()}`;
  const record: ExploreRecord = {
    goal,
    cards: { user: [], fox: makeDemoCards() },
  };

  demoStore.explorations.set(exploreId, record);
  return apiSuccess({ exploreId });
}

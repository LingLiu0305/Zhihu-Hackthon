import { randomUUID } from "node:crypto";
import {
  apiFailure,
  apiSuccess,
  isRecord,
  readJson,
} from "@/lib/api-response";
import type { ExploreRecord, SharedGoal } from "@/lib/demo-store";
import { demoStore } from "@/lib/demo-store";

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
    cards: {
      user: [],
      fox: [
        {
          id: "demo-fox-reading-break",
          title: "读完自然段落再休息",
          summary: "以内容的自然段落为停顿点，而不是固定计时。",
          condition: "适用于需要连续理解的长文。",
          reason: "减少固定铃声对阅读理解的打断。",
          sourceUrl: null,
          demo: true,
        },
      ],
    },
  };

  demoStore.explorations.set(exploreId, record);
  return apiSuccess({ exploreId });
}

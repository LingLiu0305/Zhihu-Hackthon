import { apiFailure, apiSuccess, isRecord, readJson } from "@/lib/api-response";
import type { KnowledgeCard, SharedGoal } from "@/lib/demo-store";
import { demoStore } from "@/lib/demo-store";

type ExchangeAnalysis = {
  analysis: string;
  suggestion: string;
  reason: string;
  usedCardIds: string[];
};

function makeDemoAnalysis(
  goal: SharedGoal,
  feedback: string,
  selectedCards: KnowledgeCard[],
): ExchangeAnalysis {
  const text = feedback.toLowerCase();
  const deviceSubstitution = ["平板", "换设备", "继续刷", "换了设备"].some((word) =>
    text.includes(word),
  );
  const taskOverrun = ["作业", "工作", "赶工", "做到凌晨", "写到凌晨"].some((word) =>
    text.includes(word),
  );

  if (deviceSubstitution) {
    const card = selectedCards.find((item) => item.id === "demo-fox-device-boundary");
    return {
      analysis: `围绕“${goal.question}”，这次反馈显示移开手机后，平板仍让你继续浏览。问题在于睡前约定只覆盖了手机。${card ? `本轮选中的演示卡「${card.title}」也强调把常用设备一起收好。` : ""}`,
      suggestion:
        "今晚睡前把手机和平板一起放到卧室外充电，床边只留闹钟；明早记录实际上床时间。",
      reason: "只移动手机没有覆盖替代设备，把常刷的设备一起收好能减少继续刷的机会。",
      usedCardIds: card ? [card.id] : [],
    };
  }

  if (taskOverrun) {
    const card = selectedCards.find((item) => item.id === "demo-fox-homework-cutoff");
    return {
      analysis: `围绕“${goal.question}”，这次反馈显示手机不是主要原因，作业收尾时间才挤占了睡眠。${card ? `本轮选中的演示卡「${card.title}」提供了一个收尾步骤。` : ""}`,
      suggestion:
        "明晚预先设一个作业收尾闹钟；响后写下未完成项和明天第一步，合上电脑再上床。",
      reason: "给未完成的作业留下明确续接点，能让你按计划结束当晚任务。",
      usedCardIds: card ? [card.id] : [],
    };
  }

  return {
    analysis: `围绕“${goal.question}”，这次反馈还没有指出具体的熬夜触发点。`,
    suggestion:
      "今晚睡前记下最后一小时做了什么，并选一个最容易调整的步骤试一次。",
    reason: "先记录实际触发点，再选择能在下一晚执行的调整。",
    usedCardIds: [],
  };
}

export async function POST(request: Request) {
  const body = await readJson(request);
  if (!isRecord(body)) {
    return apiFailure("BAD_REQUEST", "请求内容必须是 JSON 对象。", 400);
  }

  if (typeof body.exploreId !== "string" || !body.exploreId.trim()) {
    return apiFailure("BAD_REQUEST", "exploreId 必须是非空字符串。", 400);
  }

  if (typeof body.feedback !== "string" || !body.feedback.trim()) {
    return apiFailure("BAD_REQUEST", "feedback 必须是非空字符串。", 400);
  }

  if (
    !Array.isArray(body.selectedCardIds) ||
    !body.selectedCardIds.every((id) => typeof id === "string")
  ) {
    return apiFailure("BAD_REQUEST", "selectedCardIds 必须是字符串数组。", 400);
  }

  const record = demoStore.explorations.get(body.exploreId);
  if (!record) {
    return apiFailure("INVALID_EXPLORE_ID", "exploreId 无效或已失效，请重新探索。", 400);
  }

  if (
    body.goal !== undefined &&
    (!isRecord(body.goal) ||
      typeof body.goal.question !== "string" ||
      typeof body.goal.intent !== "string")
  ) {
    return apiFailure("BAD_REQUEST", "goal 必须包含 question 和 intent 字符串。", 400);
  }

  const cardsById = new Map(record.cards.fox.map((card) => [card.id, card]));
  const selectedCards: KnowledgeCard[] = [];
  for (const id of body.selectedCardIds as string[]) {
    const card = cardsById.get(id);
    if (!card) {
      return apiFailure("CARD_NOT_IN_EXPLORE", "所选知识卡不属于当前探索轮次。", 400);
    }
    selectedCards.push(card);
  }

  return apiSuccess(
    makeDemoAnalysis(record.goal, body.feedback.trim(), selectedCards),
  );
}

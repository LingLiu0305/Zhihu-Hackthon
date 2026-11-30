import { apiFailure, apiSuccess, isRecord, readJson } from "@/lib/api-response";

function analyzeFeedback(feedback: string) {
  const text = feedback.toLowerCase();
  const wasInterrupted = ["打断", "铃声", "中断", "刚看懂", "进入状态"].some(
    (word) => text.includes(word),
  );
  const didNotStart = ["没开始", "没能开始", "拖延", "不想开始", "迟迟不开工"].some(
    (word) => text.includes(word),
  );

  if (wasInterrupted) {
    return {
      analysis: "你已经进入阅读状态，固定铃声打断了当时的理解节奏。",
      suggestion: "下次读完眼前的小节或自然段落后再休息。",
      reason: "用内容的自然停顿点代替固定时长，减少理解中断。",
    };
  }

  if (didNotStart) {
    return {
      analysis: "当前主要困难是开始阅读的门槛偏高，还没有进入任务。",
      suggestion: "先只读摘要，并设一个五分钟的启动目标。",
      reason: "缩小第一步可以降低开始任务所需的精力。",
    };
  }

  return {
    analysis: "这次反馈还不足以判断哪种节奏最适合你。",
    suggestion: "下次先设一个较短的阅读区间，并记录最自然的停顿点。",
    reason: "先收集一次具体体验，再根据结果调整方法。",
  };
}

export async function POST(request: Request) {
  const body = await readJson(request);
  if (!isRecord(body)) {
    return apiFailure("BAD_REQUEST", "请求内容必须是 JSON 对象。", 400);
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

  if (
    body.goal !== undefined &&
    (!isRecord(body.goal) ||
      typeof body.goal.question !== "string" ||
      typeof body.goal.intent !== "string")
  ) {
    return apiFailure("BAD_REQUEST", "goal 必须包含 question 和 intent 字符串。", 400);
  }

  return apiSuccess(analyzeFeedback(body.feedback.trim()));
}

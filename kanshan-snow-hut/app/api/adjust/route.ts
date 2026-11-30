type AdjustRequest = {
  goal?: unknown;
  method?: unknown;
  explorationResult?: unknown;
  feedback?: unknown;
};

export async function POST(request: Request) {
  let body: AdjustRequest;

  try {
    body = (await request.json()) as AdjustRequest;
  } catch {
    return Response.json({ error: "请求内容必须是 JSON。" }, { status: 400 });
  }

  const requiredFields = ["goal", "method", "explorationResult", "feedback"] as const;
  const missingFields = requiredFields.filter(
    (field) => typeof body[field] !== "string",
  );

  if (missingFields.length > 0) {
    return Response.json(
      { error: `以下字段必须是字符串：${missingFields.join(", ")}。` },
      { status: 400 },
    );
  }

  return Response.json({
    nextAction: "下次读论文时，在读完一个小节后再休息。",
    reason: "这是联调用的固定样例建议，尚未调用大模型。",
    sourceIds: [],
    uncertainty: "先试一次，看看按小节休息是否更适合你。",
  });
}

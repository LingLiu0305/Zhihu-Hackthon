import { apiFailure, apiSuccess, isRecord, readJson } from "@/lib/api-response";

export async function POST(request: Request) {
  const body = await readJson(request);

  if (!isRecord(body) || typeof body.question !== "string" || !body.question.trim()) {
    return apiFailure("BAD_REQUEST", "question 必须是非空字符串。", 400);
  }

  if (body.link !== undefined && typeof body.link !== "string") {
    return apiFailure("BAD_REQUEST", "link 必须是字符串。", 400);
  }

  const question = body.question.trim();
  const link = typeof body.link === "string" ? body.link.trim() : "";
  const goal = {
    question,
    intent: link
      ? "围绕提供的知乎内容厘清问题，并尝试一个可执行的下一步。"
      : "找到一个可尝试的方法，在实践后记录反馈。",
  };

  return apiSuccess({
    goal,
    tasks: {
      user: "现实中尝试一种方法，并记录过程与遇到的问题。",
      fox: "寻找与这个问题相关的经验，并整理成可供选择的知识卡。",
    },
  });
}

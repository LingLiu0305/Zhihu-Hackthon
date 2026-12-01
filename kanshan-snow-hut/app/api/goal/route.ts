import { apiFailure, apiSuccess, isRecord, readJson } from "@/lib/api-response";
import { attachSessionHeaders, getAnonymousSession } from "@/lib/anonymous-session";
import { normalizeZhihuAnswerUrl } from "@/lib/zhihu-url.mjs";

export async function POST(request: Request) {
  const body = await readJson(request);

  if (!isRecord(body) || typeof body.question !== "string" || !body.question.trim()) {
    return apiFailure("BAD_REQUEST", "question 必须是非空字符串。", 400);
  }

  let originalAnswerUrl: string | null = null;
  if (body.link !== undefined) {
    if (typeof body.link !== "string") {
      return apiFailure("BAD_REQUEST", "link 必须是字符串。", 400);
    }
    const normalized = normalizeZhihuAnswerUrl(body.link);
    if (normalized === false) {
      return apiFailure("BAD_REQUEST", "请填写 HTTPS 知乎回答链接（问题回答页或回答页）。", 400);
    }
    originalAnswerUrl = normalized;
  }

  const question = body.question.trim();
  const goal = {
    question,
    intent: originalAnswerUrl
      ? "围绕提供的知乎内容厘清问题，并尝试一个可执行的下一步。"
      : "找到一个可尝试的方法，在实践后记录反馈。",
    originalAnswerUrl,
  };

  const session = getAnonymousSession(request);
  return attachSessionHeaders(apiSuccess({
    goal,
    tasks: {
      user: "现实中尝试一种方法，并记录过程与遇到的问题。",
      fox: "寻找与这个问题相关的经验，并整理成可供选择的知识卡。",
    },
  }), session);
}

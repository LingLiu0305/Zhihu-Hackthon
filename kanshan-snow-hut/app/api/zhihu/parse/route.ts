import { apiSuccess } from "@/lib/api-response";
import { objectBody, RouteError, sessionRoute } from "@/lib/session-route";
import { searchZhihuCandidates } from "@/lib/zhihu-search";
import { normalizeZhihuAnswerUrl } from "@/lib/zhihu-url.mjs";

export function POST(request: Request) {
  return sessionRoute(request, async () => {
    const url = normalizeZhihuAnswerUrl((await objectBody(request)).url);
    if (!url) throw new RouteError("只支持知乎回答链接。");
    const id = url.split("/").at(-1);
    let candidates;
    try {
      candidates = await searchZhihuCandidates({ question: url, intent: "" });
    } catch {
      throw new RouteError("知乎暂时无法读取这条回答，请稍后重试。", 502, "RETRIEVE_FAILED");
    }
    const match = candidates.find(candidate => {
      const candidateUrl = normalizeZhihuAnswerUrl(candidate.url);
      return candidateUrl && candidateUrl.split("/").at(-1) === id;
    });
    if (!match) throw new RouteError("知乎搜索未返回这条回答，仍可保留原文链接。", 404, "RETRIEVE_FAILED");
    return apiSuccess({ url, title: match.title, author: match.author ?? null,
      summary: match.excerpt ? Array.from(match.excerpt).slice(0, 200).join("") : null });
  });
}

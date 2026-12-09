import type { KnowledgeCard, SharedGoal } from "@/lib/demo-store";
import { upstreamRateLimit, type UpstreamCall } from "./zhida.ts";

const SEARCH_ENDPOINT =
  "https://developer.zhihu.com/api/v1/content/zhihu_search";
const SEARCH_TIMEOUT_MS = 12_000;
const MAX_CANDIDATES = 5;

export type ZhihuSearchCandidate = {
  sourceId: string;
  title: string;
  excerpt: string;
  url: string;
  author?: string;
};

type ZhihuItem = {
  Title?: unknown;
  Url?: unknown;
  ContentText?: unknown;
  AuthorName?: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cleanText(value: string) {
  return value
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function isZhihuUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      (url.protocol === "https:" || url.protocol === "http:") &&
      !url.username && !url.password &&
      (url.hostname === "zhihu.com" || url.hostname.endsWith(".zhihu.com"))
    );
  } catch {
    return false;
  }
}

function mapItem(item: ZhihuItem): Omit<ZhihuSearchCandidate, "sourceId"> | null {
  const title = typeof item.Title === "string" ? cleanText(item.Title) : "";
  const sourceUrl = typeof item.Url === "string" ? item.Url.trim() : "";
  const excerpt =
    typeof item.ContentText === "string" ? cleanText(item.ContentText) : "";

  if (!title || !sourceUrl || !isZhihuUrl(sourceUrl)) return null;

  return {
    title,
    excerpt: excerpt.slice(0, 1_200),
    url: sourceUrl,
    ...(typeof item.AuthorName === "string" && cleanText(item.AuthorName) && { author: cleanText(item.AuthorName).slice(0, 100) }),
  };
}

export async function searchZhihuCandidates(
  goal: SharedGoal,
  options: { env?: NodeJS.ProcessEnv; fetchImpl?: typeof fetch; signal?: AbortSignal; call?: UpstreamCall } = {},
): Promise<ZhihuSearchCandidate[]> {
  const accessSecret = (options.env ?? process.env).ZHIHU_ACCESS_SECRET?.trim();
  if (!accessSecret) {
    throw new Error("未配置知乎搜索凭据，请设置服务端 ZHIHU_ACCESS_SECRET。");
  }

  const url = new URL(SEARCH_ENDPOINT);
  url.searchParams.set("Query", `${goal.question} ${goal.intent}`.trim());
  url.searchParams.set("Count", "5");

  const timeout = AbortSignal.timeout(SEARCH_TIMEOUT_MS);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  let response: Response;
  try {
    response = await (options.fetchImpl ?? fetch)(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessSecret}`,
        "X-Request-Timestamp": String(Math.floor(Date.now() / 1000)),
        "Content-Type": "application/json",
      },
      cache: "no-store",
      signal,
    });
  } catch {
    throw new Error("暂时无法连接知乎搜索服务，请稍后重试。");
  }

  if (response.status === 429 && options.call) {
    throw await upstreamRateLimit(response, options.call, accessSecret);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error("知乎搜索服务返回了无法读取的数据，请稍后重试。");
  }

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error("知乎搜索凭据无效或已过期，请检查服务端配置。");
    }
    throw new Error(`知乎搜索暂不可用（HTTP ${response.status}），请稍后重试。`);
  }

  if (!isRecord(payload) || payload.Code !== 0 || !isRecord(payload.Data)) {
    throw new Error("知乎搜索未成功返回结果，请稍后重试。");
  }

  const items = payload.Data.Items;
  if (!Array.isArray(items)) {
    throw new Error("知乎搜索返回格式暂不受支持，请稍后重试。");
  }

  const seenUrls = new Set<string>();
  return items
    .filter(isRecord)
    .map((item) => mapItem(item))
    .filter((item): item is Omit<ZhihuSearchCandidate, "sourceId"> => item !== null)
    .filter((item) => {
      const parsed = new URL(item.url);
      const key = `${parsed.hostname.toLowerCase()}${parsed.pathname}`.toLowerCase();
      if (seenUrls.has(key)) return false;
      seenUrls.add(key);
      return true;
    })
    .slice(0, MAX_CANDIDATES)
    .map((item) => ({ ...item, sourceId: `src_${crypto.randomUUID()}` }));
}

/** Retained for callers that still need the legacy direct card mapping. */
export async function searchZhihu(goal: SharedGoal): Promise<KnowledgeCard[]> {
  const candidates = await searchZhihuCandidates(goal);
  return candidates.slice(0, 3).map((candidate) => ({
    id: `zhihu-${crypto.randomUUID()}`,
    title: candidate.title,
    summary: candidate.excerpt || "知乎搜索结果未提供摘要，请打开原文查看。",
    condition: "原文未说明",
    reason: "知乎搜索摘要尚未经过模型整理；请打开原文核对具体做法。",
    sourceUrl: candidate.url,
    demo: false,
  }));
}

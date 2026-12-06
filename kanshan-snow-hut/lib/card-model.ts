import type { ZhidaMessage } from "@/lib/zhida";

const REQUEST_TIMEOUT_MS = 25_000;
const CARD_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["cards"],
  properties: {
    cards: {
      type: "array",
      maxItems: 3,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["sourceId", "title", "summary", "condition", "reason"],
        properties: {
          sourceId: { type: "string" },
          title: { type: "string", minLength: 1, maxLength: 16 },
          summary: { type: "string", minLength: 1, maxLength: 60 },
          condition: { type: "string", minLength: 1, maxLength: 160 },
          reason: { type: "string", minLength: 1, maxLength: 240 },
        },
      },
    },
  },
} as const;

export type CardModelErrorCode = "AUTH_REQUIRED" | "RETRIEVE_FAILED" | "SERVER_ERROR";

export class CardModelError extends Error {
  code: CardModelErrorCode;
  status: number;

  constructor(code: CardModelErrorCode, message: string, status: number) {
    super(message);
    this.name = "CardModelError";
    this.code = code;
    this.status = status;
  }
}

export type CardModelOptions = {
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  onPartialJson?: (json: string) => void;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function endpointFromBase(baseUrl: string): string {
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new CardModelError("SERVER_ERROR", "知识卡模型 Base URL 格式无效。", 500);
  }
  const localHttp = url.protocol === "http:" && ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  if (url.protocol !== "https:" && !localHttp) {
    throw new CardModelError("SERVER_ERROR", "知识卡模型接口必须使用 HTTPS。", 500);
  }
  if (url.username || url.password || url.hash) {
    throw new CardModelError("SERVER_ERROR", "知识卡模型 Base URL 格式无效。", 500);
  }
  url.pathname = url.pathname.replace(/\/+$/, "");
  if (!url.pathname.endsWith("/chat/completions")) {
    url.pathname = `${url.pathname}/chat/completions`;
  }
  return url.toString();
}

function parseContent(content: string): unknown {
  const normalized = content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(normalized);
  } catch {
    const start = normalized.indexOf("{");
    const end = normalized.lastIndexOf("}");
    if (start < 0 || end <= start) {
      throw new CardModelError("SERVER_ERROR", "知识卡模型没有返回 JSON，请重试。", 502);
    }
    try {
      return JSON.parse(normalized.slice(start, end + 1));
    } catch {
      throw new CardModelError("SERVER_ERROR", "知识卡模型返回的 JSON 无效，请重试。", 502);
    }
  }
}

export function requestCardModelJson(messages: ZhidaMessage[], options: CardModelOptions = {}) {
  return requestStructuredModelJson(messages, "kanshan_knowledge_cards", CARD_SCHEMA, options);
}

export async function requestStructuredModelJson(
  messages: ZhidaMessage[],
  name: string,
  schema: object,
  options: CardModelOptions = {},
): Promise<unknown> {
  const env = options.env ?? process.env;
  const apiKey = env.KANSHAN_CARD_MODEL_API_KEY?.trim();
  const baseUrl = env.KANSHAN_CARD_MODEL_BASE_URL?.trim();
  const model = env.KANSHAN_CARD_MODEL_ID?.trim();
  if (!apiKey) {
    throw new CardModelError("AUTH_REQUIRED", "未配置知识卡模型 API Key，请在后端 .env.local 设置。", 401);
  }
  if (!baseUrl || !model) {
    throw new CardModelError("SERVER_ERROR", "知识卡模型 Base URL 或模型 ID 未配置。", 500);
  }

  const endpoint = endpointFromBase(baseUrl);
  const jsonSchemaEnabled = env.KANSHAN_CARD_MODEL_JSON_SCHEMA?.trim().toLowerCase() !== "false";
  const body: Record<string, unknown> = { model, messages, stream: Boolean(options.onPartialJson) };
  if (jsonSchemaEnabled) {
    body.response_format = {
      type: "json_schema",
      json_schema: { name, strict: true, schema },
    };
  }

  const signal = options.signal
    ? AbortSignal.any([options.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)])
    : AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  let response: Response;
  try {
    response = await (options.fetchImpl ?? fetch)(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      cache: "no-store",
      redirect: "error",
      signal,
    });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    throw new CardModelError(
      "RETRIEVE_FAILED",
      timedOut ? "知识卡模型响应超时，搜索摘要仍可查看。" : "暂时无法连接知识卡模型服务。",
      timedOut ? 504 : 502,
    );
  }

  if (response.status === 401 || response.status === 403) {
    throw new CardModelError("AUTH_REQUIRED", "知识卡模型 API Key 无效或无权访问当前模型。", 401);
  }
  if (!response.ok) {
    throw new CardModelError("RETRIEVE_FAILED", `知识卡模型暂不可用（HTTP ${response.status}）。`, 502);
  }

  if (options.onPartialJson && response.headers.get("content-type")?.includes("text/event-stream") && response.body) {
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    let content = "";
    let completed = false;
    try {
      while (!completed) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          const data = line.slice(5).trim();
          if (data === "[DONE]") { completed = true; break; }
          const choice = JSON.parse(data).choices?.[0];
          if (choice?.finish_reason === "stop") completed = true;
          const delta = choice?.delta?.content;
          if (typeof delta !== "string") continue;
          content += delta;
          if (content.length > 100_000) throw new Error("stream too large");
          options.onPartialJson(content);
        }
      }
      if (!completed) throw new Error("incomplete model reply");
      return parseContent(content);
    } catch {
      throw new CardModelError("RETRIEVE_FAILED", "模型回复中断，请重试。", signal.aborted ? 504 : 502);
    } finally {
      await reader.cancel().catch(() => {});
    }
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new CardModelError("RETRIEVE_FAILED", "知识卡模型服务返回了无法读取的数据。", 502);
  }
  if (
    !isRecord(payload) ||
    !Array.isArray(payload.choices) ||
    !isRecord(payload.choices[0]) ||
    !isRecord(payload.choices[0].message) ||
    typeof payload.choices[0].message.content !== "string" ||
    !payload.choices[0].message.content.trim()
  ) {
    throw new CardModelError("SERVER_ERROR", "知识卡模型没有返回可用内容。", 502);
  }

  return parseContent(payload.choices[0].message.content);
}

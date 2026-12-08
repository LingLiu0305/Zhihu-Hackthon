import { createPractice, listPractices } from "@/lib/practice-api";
import { attachSessionHeaders, getAnonymousSession } from "@/lib/anonymous-session";
import { apiFailure, apiSuccess, isRecord, type ApiErrorCode } from "@/lib/api-response";
import { parsePractice, practiceId, practiceRevision } from "@/lib/practice";
import { store } from "@/lib/store-instance.mjs";

const errors: Partial<Record<ApiErrorCode, number>> = {
  BAD_REQUEST: 400,
  PRACTICE_NOT_FOUND: 404,
  PRACTICE_STATE_CONFLICT: 409,
  REQUEST_CONFLICT: 409,
};
const maximumBodyBytes = 8 * 1024 * 1024;

async function readPracticeBody(request: Request): Promise<Record<string, unknown>> {
  const contentType = request.headers.get("Content-Type")?.split(";")[0]?.trim().toLowerCase();
  if (contentType !== "application/json") throw new Error("Content-Type 必须是 application/json。");
  const reader = request.body?.getReader();
  if (!reader) throw new Error("请求内容必须是 JSON 对象。");
  const decoder = new TextDecoder();
  let size = 0;
  let json = "";
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.byteLength;
    if (size > maximumBodyBytes) {
      await reader.cancel();
      throw new Error("请求内容超过 8 MiB。");
    }
    json += decoder.decode(chunk.value, { stream: true });
  }
  let value: unknown;
  try {
    value = JSON.parse(json + decoder.decode());
  } catch {
    throw new Error("请求内容必须是 JSON 对象。");
  }
  if (!isRecord(value)) throw new Error("请求内容必须是 JSON 对象。");
  return value;
}

async function withSession(request: Request, action: (id: string) => Response | Promise<Response>) {
  const session = getAnonymousSession(request);
  let response: Response;
  try {
    response = await action(session.id);
  } catch (error) {
    const code = (error as { code?: ApiErrorCode })?.code;
    const status = code && errors[code];
    response = code && status && error instanceof Error
      ? apiFailure(code, error.message, status)
      : apiFailure("SERVER_ERROR", "暂时无法访问实践数据，请重试。", 500);
  }
  return attachSessionHeaders(response, session);
}

export const GET = listPractices;
export const POST = createPractice;

export function PUT(request: Request) {
  return withSession(request, async id => {
    let practice, revision;
    try {
      const body = await readPracticeBody(request);
      practice = parsePractice(body.practice);
      revision = practiceRevision(body.revision);
    } catch (error) {
      return apiFailure("BAD_REQUEST", (error as Error).message);
    }
    return apiSuccess({ practice: store.savePractice(id, practice, revision) });
  });
}

export function DELETE(request: Request) {
  return withSession(request, async sessionId => {
    let id, revision;
    try {
      const body = await readPracticeBody(request);
      id = practiceId(body.id);
      revision = practiceRevision(body.revision, 1);
    } catch (error) {
      return apiFailure("BAD_REQUEST", (error as Error).message);
    }
    return apiSuccess({ id, revision: store.deletePractice(sessionId, id, revision) });
  });
}

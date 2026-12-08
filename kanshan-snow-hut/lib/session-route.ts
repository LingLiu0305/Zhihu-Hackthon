import { attachSessionHeaders, getAnonymousSession } from "@/lib/anonymous-session";
import { apiFailure, isRecord, readJson, type ApiErrorCode } from "@/lib/api-response";

export class RouteError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;

  constructor(message: string, status = 400, code: ApiErrorCode = "BAD_REQUEST") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function sessionRoute(request: Request, action: (sessionId: string) => Response | Promise<Response>) {
  const session = getAnonymousSession(request);
  try {
    return attachSessionHeaders(await action(session.id), session);
  } catch (error) {
    const response = error instanceof RouteError || (error instanceof Error && "status" in error && "code" in error)
      ? apiFailure(error.code as ApiErrorCode, error.message, Number(error.status))
      : apiFailure("SERVER_ERROR", "暂时无法完成操作，请稍后重试。", 500);
    return attachSessionHeaders(response, session);
  }
}

export async function objectBody(request: Request) {
  const body = await readJson(request);
  if (!isRecord(body)) throw new RouteError("请求内容必须是 JSON 对象。");
  return body;
}

export function textField(value: unknown, label: string, max: number, allowEmpty = false) {
  if (typeof value !== "string" || value.trim().length > max || (!allowEmpty && !value.trim())) {
    throw new RouteError(`${label} 必须是${allowEmpty ? "不超过" : "1–"}${max} 字的文本。`);
  }
  return value.trim();
}

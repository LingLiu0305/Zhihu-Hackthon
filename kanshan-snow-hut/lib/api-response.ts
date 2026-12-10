export type ApiErrorCode =
  | "RETRIEVE_FAILED"
  | "AUTH_REQUIRED"
  | "BAD_REQUEST"
  | "INVALID_EXPLORE_ID"
  | "PRACTICE_NOT_FOUND"
  | "PRACTICE_CHANGED"
  | "PRACTICE_FEEDBACK_REQUIRED"
  | "PRACTICE_REVIEW_REQUIRED"
  | "PRACTICE_JOURNAL_REQUIRED"
  | "CONVERSATION_NOT_FOUND"
  | "CONVERSATION_CHANGED"
  | "PRACTICE_STATE_CONFLICT"
  | "JOURNAL_NOT_FOUND"
  | "QUESTION_NOT_FOUND"
  | "EXPERIENCE_NOT_FOUND"
  | "CARD_NOT_IN_EXPLORE"
  | "PLAN_NOT_FOUND"
  | "PLAN_VERSION_CONFLICT"
  | "REQUEST_CONFLICT"
  | "RATE_LIMITED"
  | "EXPLORE_NOT_READY"
  | "SERVER_ERROR";

export function apiSuccess<T>(data: T, status = 200) {
  return Response.json({ ok: true, data, error: null }, { status });
}

export function apiFailure(
  code: ApiErrorCode,
  message: string,
  status = 400,
  retryAfterSeconds?: number,
) {
  return Response.json(
    { ok: false, data: null, error: { code, message, ...(retryAfterSeconds !== undefined && { retryAfterSeconds }) } },
    { status, headers: retryAfterSeconds === undefined ? undefined : { "Retry-After": String(retryAfterSeconds) } },
  );
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

import { attachSessionHeaders, getAnonymousSession } from "@/lib/anonymous-session";
import { apiFailure, apiSuccess } from "@/lib/api-response";
import { store } from "@/lib/store-instance.mjs";

export function GET(request: Request) {
  const session = getAnonymousSession(request);
  const query = new URL(request.url).searchParams;
  const limit = Number(query.get("limit") ?? 30);
  const offset = Number(query.get("offset") ?? 0);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(offset) || offset < 0) {
    return attachSessionHeaders(apiFailure("BAD_REQUEST", "分页参数无效。"), session);
  }
  const rows = store.listConversations(session.id, limit + 1, offset);
  return attachSessionHeaders(apiSuccess({
    conversations: rows.slice(0, limit),
    nextOffset: rows.length > limit ? offset + limit : null,
  }), session);
}

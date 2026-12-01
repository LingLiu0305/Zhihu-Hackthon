import {
  attachSessionHeaders,
  getAnonymousSession,
} from "@/lib/anonymous-session";
import { apiFailure, apiSuccess, isRecord, readJson } from "@/lib/api-response";
import type { JournalEntry } from "@/lib/demo-store";
import { store } from "@/lib/store-instance.mjs";
import { randomUUID } from "node:crypto";

const entryFields = ["goal", "tried", "analysis", "next", "time"] as const;

export async function GET(request: Request) {
  const session = getAnonymousSession(request);
  const history = store.listJournal(session.id);
  return attachSessionHeaders(apiSuccess({ history }), session);
}

export async function POST(request: Request) {
  const body = await readJson(request);
  if (!isRecord(body)) {
    return apiFailure("BAD_REQUEST", "请求内容必须是 JSON 对象。", 400);
  }

  const entryValue = body.entry;
  if (!isRecord(entryValue)) {
    return apiFailure("BAD_REQUEST", "entry 必须是记录对象。", 400);
  }

  const invalidField = entryFields.find(
    (field) => typeof entryValue[field] !== "string",
  );
  if (invalidField) {
    return apiFailure("BAD_REQUEST", `entry.${invalidField} 必须是字符串。`, 400);
  }

  const session = getAnonymousSession(request);
  const entry = Object.fromEntries(
    entryFields.map((field) => [field, entryValue[field]]),
  ) as JournalEntry;
  store.addJournalEntry({ sessionId: session.id, entryId: randomUUID(), entry });

  return attachSessionHeaders(apiSuccess({ ok: true }), session);
}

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
  const session = getAnonymousSession(request);
  const body = await readJson(request);
  if (!isRecord(body)) {
    return attachSessionHeaders(apiFailure("BAD_REQUEST", "请求内容必须是 JSON 对象。", 400), session);
  }

  const entryValue = body.entry;
  if (!isRecord(entryValue)) {
    return attachSessionHeaders(apiFailure("BAD_REQUEST", "entry 必须是记录对象。", 400), session);
  }

  const invalidField = entryFields.find(
    (field) => typeof entryValue[field] !== "string",
  );
  if (invalidField) {
    return attachSessionHeaders(apiFailure("BAD_REQUEST", `entry.${invalidField} 必须是字符串。`, 400), session);
  }
  if (entryValue.attemptedAction !== undefined && typeof entryValue.attemptedAction !== "string") {
    return attachSessionHeaders(apiFailure("BAD_REQUEST", "entry.attemptedAction 必须是字符串。", 400), session);
  }

  const entryId = typeof body.entryId === "string" ? body.entryId.trim() : randomUUID();
  if (!entryId || entryId.length > 128) {
    return attachSessionHeaders(apiFailure("BAD_REQUEST", "entryId 必须是 1–128 个字符的字符串。", 400), session);
  }
  const exploreId = body.exploreId === undefined || body.exploreId === null ? null : body.exploreId;
  if (exploreId !== null && (typeof exploreId !== "string" || !exploreId.trim())) {
    return attachSessionHeaders(apiFailure("BAD_REQUEST", "exploreId 必须是非空字符串。", 400), session);
  }
  const usedCardIds = body.usedCardIds === undefined ? [] : body.usedCardIds;
  if (!Array.isArray(usedCardIds) || !usedCardIds.every((id) => typeof id === "string")) {
    return attachSessionHeaders(apiFailure("BAD_REQUEST", "usedCardIds 必须是字符串数组。", 400), session);
  }
  const entry = Object.fromEntries(
    entryFields.map((field) => [field, entryValue[field]]),
  ) as JournalEntry;
  Object.assign(entry, { entryId });
  if (typeof entryValue.attemptedAction === "string") Object.assign(entry, { attemptedAction: entryValue.attemptedAction });
  for (const field of ["practiceId", "privateNote"] as const) {
    const value = entryValue[field];
    if (value === undefined) continue;
    if (typeof value !== "string" || value.length > (field === "privateNote" ? 4000 : 128)) {
      return attachSessionHeaders(apiFailure("BAD_REQUEST", `entry.${field} 格式无效。`), session);
    }
    if (field === "practiceId" && !store.getNotebookItem(session.id, "practice", value)) {
      return attachSessionHeaders(apiFailure("PRACTICE_NOT_FOUND", "找不到关联实践。", 404), session);
    }
    Object.assign(entry, { [field]: value });
  }
  if (exploreId) {
    const exploration = store.getExploration(session.id, exploreId);
    if (!exploration || exploration.status !== "returned") {
      return attachSessionHeaders(apiFailure("INVALID_EXPLORE_ID", "exploreId 无效或尚未完成。", 400), session);
    }
    const cards = new Map(exploration.cards.fox.map((card) => [card.id, card]));
    const references = [];
    for (const id of usedCardIds as string[]) {
      const card = cards.get(id);
      if (!card) return attachSessionHeaders(apiFailure("CARD_NOT_IN_EXPLORE", "引用卡片不属于当前探索轮次。", 400), session);
      references.push({ id: card.id, title: card.title, sourceUrl: card.sourceUrl });
    }
    Object.assign(entry, { originalAnswerUrl: exploration.originalAnswerUrl, references });
  } else if ((usedCardIds as string[]).length) {
    return attachSessionHeaders(apiFailure("BAD_REQUEST", "提供 usedCardIds 时必须同时提供 exploreId。", 400), session);
  }

  try {
    const saved = store.addJournalEntry({ sessionId: session.id, entryId, exploreId, entry });
    return attachSessionHeaders(apiSuccess({ ok: true, entry: saved.entry }), session);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "REQUEST_CONFLICT") {
      return attachSessionHeaders(apiFailure("REQUEST_CONFLICT", error.message, 409), session);
    }
    return attachSessionHeaders(apiFailure("SERVER_ERROR", "手账保存失败，请稍后重试。", 500), session);
  }
}

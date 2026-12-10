import { randomUUID } from "node:crypto";
import { apiSuccess, isRecord } from "@/lib/api-response";
import { planStages } from "@/lib/plan-fields";
import { objectBody, RouteError, sessionRoute, textField } from "@/lib/session-route";
import { store } from "@/lib/store-instance.mjs";
import type { NotebookItem } from "@/lib/store.mjs";

type Status = "ready" | "active" | "paused" | "ended";
type Feedback = { id: string; text: string; version: number; time: string };
type Version = { action: string; reason: string; changeLabel?: string; replacedAt: number };
type Practice = NotebookItem & {
  title: string;
  goal: string;
  action: string;
  status: Status;
  records: Feedback[];
  versions: Version[];
  journalEntryId?: string;
};
export type PracticeContext = { params: Promise<{ id: string }> };
type Operation = "update" | "delete" | "records" | "adjust" | "review";

function practiceFields(body: Record<string, unknown>) {
  const fields: Record<string, unknown> = {};
  for (const [key, limit] of Object.entries({ title: 80, goal: 500, action: 4000,
    period: 120, frequency: 120, recordDraft: 2000 })) {
    if (body[key] !== undefined) fields[key] = textField(body[key], key, limit, ["period", "frequency", "recordDraft"].includes(key));
  }
  if (body.stages !== undefined) fields.stages = body.stages === null ? null : planStages(body.stages);
  if (body.reminder !== undefined) {
    const reminder = body.reminder;
    fields.reminder = reminder === null ? null : isRecord(reminder)
      ? { date: textField(reminder.date, "reminder.date", 30), time: textField(reminder.time, "reminder.time", 30) }
      : textField(reminder, "reminder", 80);
  }
  if (body.reviewDraft !== undefined) {
    if (body.reviewDraft !== null && (!isRecord(body.reviewDraft) || JSON.stringify(body.reviewDraft).length > 8000)) {
      throw new RouteError("reviewDraft 必须是大小受限的对象或 null。");
    }
    fields.reviewDraft = body.reviewDraft;
  }
  return fields;
}

export function listPractices(request: Request) {
  return sessionRoute(request, sessionId => {
    const status = new URL(request.url).searchParams.get("status");
    if (status && !["ready", "active", "paused", "ended"].includes(status)) throw new RouteError("实践状态无效。");
    const notebook = store.listNotebookItems(sessionId, "practice");
    const practices = [...notebook, ...store.listPractices(sessionId).filter(item => !notebook.some(current => current.id === item.id))]
      .filter(item => !status || item.status === status);
    return apiSuccess({ practices });
  });
}

export function createPractice(request: Request) {
  return sessionRoute(request, async sessionId => {
    const body = await objectBody(request);
    const id = body.id === undefined ? `prac_${randomUUID()}` : textField(body.id, "id", 128);
    const fields = practiceFields(body);
    const title = textField(body.title, "title", 80);
    const goal = textField(body.goal, "goal", 500);
    const action = textField(body.action, "action", 4000);
    const status = body.status ?? "ready";
    if (status !== "ready" && status !== "active") throw new RouteError("新实践状态必须为 ready 或 active。");
    const conversationId = body.conversationId === undefined || body.conversationId === null ? null
      : textField(body.conversationId, "conversationId", 128);
    if (conversationId && !store.listConversationTurns(sessionId, conversationId, 1).length) {
      throw new RouteError("找不到关联对话。", 404, "CONVERSATION_NOT_FOUND");
    }
    let source = null;
    if (body.source !== undefined && body.source !== null) {
      if (!isRecord(body.source) || JSON.stringify(body.source).length > 8000) throw new RouteError("source 格式无效。");
      for (const key of ["url", "sourceUrl"]) {
        if (body.source[key] !== undefined && body.source[key] !== "" &&
          (typeof body.source[key] !== "string" || !/^https:\/\//u.test(body.source[key]))) throw new RouteError("来源链接必须使用 HTTPS。");
      }
      source = body.source;
    }
    const now = Date.now();
    const result = store.changeNotebookItem(sessionId, "practice", id, existing => {
      if (existing) {
        if (existing.title !== title || existing.goal !== goal || existing.action !== action || existing.conversationId !== conversationId) {
          throw new RouteError("该实践 ID 已使用。", 409, "REQUEST_CONFLICT");
        }
        return { item: existing };
      }
      return { item: { ...fields, id, title, goal, action, status, source, conversationId, createdAt: now,
        updatedAt: now, startedAt: status === "active" ? now : null, records: [], versions: [] } };
    });
    return apiSuccess({ practice: result?.item });
  });
}

function conflict(message: string): never {
  throw new RouteError(message, 409, "PRACTICE_STATE_CONFLICT");
}

export function practiceOperation(request: Request, context: PracticeContext, operation: Operation) {
  return sessionRoute(request, async sessionId => {
    const id = textField((await context.params).id, "id", 128);
    const body = operation === "delete" ? {} : await objectBody(request);
    const now = Date.now();
    let record: Feedback | undefined;
    const result = store.changeNotebookItem(sessionId, "practice", id, previous => {
      if (!previous) return;
      const item = previous as Practice;
      if (operation === "delete") {
        if (item.status !== "ready") conflict("只能删除未开始的实践。");
        return { item: null };
      }
      if (operation === "review" && item.status === "ended" && item.journalEntryId) return { item };
      if (item.status === "ended") conflict("这次实践已经结束。");
      if (operation === "update") {
        const fields = practiceFields(body);
        const allowed = { ready: ["ready", "active"], active: ["active", "paused"], paused: ["paused", "active"] };
        const status = body.status ?? item.status;
        if (typeof status !== "string" || !allowed[item.status].includes(status)) conflict("不能切换到该实践状态。");
        if (item.status !== "ready" && fields.action !== undefined && fields.action !== item.action) {
          conflict("进行中的行动方案请通过 adjust 修改，以保留旧版本。");
        }
        return { item: { ...item, ...fields, status, updatedAt: now,
          ...(status === "active" && item.status === "ready" ? { startedAt: now } : {}),
          ...(status === "active" && item.status === "paused" ? { resumedAt: now } : {}) } };
      }
      if (item.status === "ready") conflict("请先开始这次实践。");
      if (operation === "records") {
        const text = textField(body.text, "text", 2000);
        const recordId = body.id === undefined ? randomUUID() : textField(body.id, "record.id", 128);
        const existing = item.records.find(entry => entry.id === recordId);
        if (existing) {
          if (existing.text !== text) throw new RouteError("该反馈 ID 已使用。", 409, "REQUEST_CONFLICT");
          record = existing;
          return { item };
        }
        const version = body.version ?? item.versions.length + 1;
        if (!Number.isInteger(version) || typeof version !== "number" || version < 1 || version > item.versions.length + 1) {
          throw new RouteError("反馈所关联的方案版本无效。");
        }
        if (item.records.length >= 500) conflict("这次实践的反馈已达到 500 条。");
        record = { id: recordId, text, version, time: new Date(now).toISOString() };
        return { item: { ...item, records: [...item.records, record], updatedAt: now } };
      }
      if (operation === "adjust") {
        const action = textField(body.action, "action", 4000);
        const reason = textField(body.reason, "reason", 1000);
        const changeLabel = body.changeLabel === undefined ? undefined : textField(body.changeLabel, "changeLabel", 60);
        if (action === item.action) return { item };
        if (item.versions.length >= 100) conflict("这次实践的方案版本已达到 100 条。");
        return { item: { ...item, action, updatedAt: now,
          versions: [...item.versions, { action: item.action, reason, changeLabel, replacedAt: now }] } };
      }
      const summary = textField(body.summary, "summary", 2000);
      const attempted = textField(body.attempted, "attempted", 500);
      const reviewResult = textField(body.result, "result", 1000);
      const next = textField(body.next, "next", 1000);
      const journalEntryId = `review_${randomUUID()}`;
      return {
        item: { ...item, status: "ended", endedAt: now, updatedAt: now, journalEntryId,
          review: { summary, attempted, result: reviewResult, next } },
        journal: { entryId: journalEntryId, practiceId: id, goal: item.title, analysis: summary, summary,
          attemptedAction: item.action, tried: item.records.at(-1)?.text ?? attempted, next, time: new Date(now).toISOString() },
      };
    });
    if (!result) throw new RouteError("找不到这条实践。", 404, "PRACTICE_NOT_FOUND");
    if (operation === "delete") return apiSuccess({ deleted: true });
    return apiSuccess({ practice: result.item, ...(record && { record }),
      ...(operation === "review" && { journalEntryId: result.item?.journalEntryId }) });
  });
}

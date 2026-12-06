import { attachSessionHeaders, getAnonymousSession } from "@/lib/anonymous-session";
import { apiFailure, apiSuccess, isRecord, readJson } from "@/lib/api-response";
import { store } from "@/lib/store-instance.mjs";
import type { ConversationPractice } from "@/lib/store.mjs";

function respond(request: Request, action: (sessionId: string) => Response) {
  const session = getAnonymousSession(request);
  try {
    return attachSessionHeaders(action(session.id), session);
  } catch (error) {
    if (isRecord(error) && error.code === "PLAN_VERSION_CONFLICT") {
      return attachSessionHeaders(apiFailure(error.code, "请刷新对话并确认当前的计划版本。", 409), session);
    }
    if (isRecord(error) && error.code === "PRACTICE_STATE_CONFLICT") {
      return attachSessionHeaders(apiFailure(error.code, "当前实践状态无法新增反馈。", 409), session);
    }
    if (isRecord(error) && error.code === "PRACTICE_JOURNAL_REQUIRED") {
      return attachSessionHeaders(apiFailure(error.code, "先把上一轮复盘保存到手帐。", 409), session);
    }
    return attachSessionHeaders(apiFailure("SERVER_ERROR", "暂时无法处理这条实践，请重试。", 500), session);
  }
}

function practiceResponse(practice: ConversationPractice | null) {
  return practice
    ? apiSuccess({ practice })
    : apiFailure("PRACTICE_NOT_FOUND", "找不到这条实践。", 404);
}

function field(value: unknown, limit: number) {
  if (typeof value !== "string") return "";
  const text = value.trim();
  return text.length <= limit ? text : "";
}

export function GET(request: Request) {
  return respond(request, sessionId => {
    const id = new URL(request.url).searchParams.get("id");
    return id === null
      ? apiSuccess({ practices: store.listConversationPractices(sessionId) })
      : practiceResponse(store.getConversationPractice(sessionId, id));
  });
}

export async function POST(request: Request) {
  const body = await readJson(request);
  return respond(request, sessionId => {
    if (isRecord(body) && body.action === "prepare_review") {
      const id = field(body.id, 64);
      return id ? practiceResponse(store.preparePracticeReview(sessionId, id)) : apiFailure("BAD_REQUEST", "请提供实践编号。");
    }
    if (isRecord(body) && body.previousPracticeId !== undefined) {
      const previousPracticeId = field(body.previousPracticeId, 64);
      const firstAction = field(body.firstAction, 400);
      if (!previousPracticeId || !firstAction) {
        return apiFailure("BAD_REQUEST", "请选择上一轮实践，并填写 1–400 字的行动。");
      }
      return practiceResponse(store.startNextConversationPractice(sessionId, previousPracticeId, firstAction));
    }
    const conversationId = isRecord(body) ? field(body.conversationId, 64) : "";
    const versionId = isRecord(body) ? field(body.versionId, 64) : "";
    const legacyMessageId = isRecord(body) ? field(body.messageId, 64) : "";
    if (isRecord(body) && body.versionId !== undefined && (!versionId || (legacyMessageId && legacyMessageId !== versionId))) {
      return apiFailure("BAD_REQUEST", "计划版本与消息编号不匹配。");
    }
    if (isRecord(body) && body.action === "confirm_plan") {
      if (!conversationId || !versionId) return apiFailure("BAD_REQUEST", "请选择具体的计划版本。");
      const harness = store.confirmPlan(sessionId, conversationId, versionId);
      return harness ? apiSuccess({ harness }) : apiFailure("PLAN_NOT_FOUND", "找不到这条计划。", 404);
    }
    const messageId = versionId || legacyMessageId;
    const firstAction = isRecord(body) ? field(body.firstAction, 300) : "";
    if (!isRecord(body) || !conversationId || !messageId || !firstAction) {
      return apiFailure("BAD_REQUEST", "请选择一条计划，并填写 1–300 字的第一步。");
    }

    const practice = store.startConversationPractice({
      sessionId, conversationId, messageId, firstAction, requireConfirmation: Boolean(versionId),
      title: field(body.title, 56) || "聊天实践",
      timing: field(body.timing, 48),
    });
    return practice
      ? apiSuccess({ practice, harness: store.getHarness(sessionId, conversationId) })
      : apiFailure("CONVERSATION_NOT_FOUND", "找不到这条计划所在的对话。", 404);
  });
}

export async function PATCH(request: Request) {
  const body = await readJson(request);
  return respond(request, sessionId => {
    const id = isRecord(body) ? field(body.id, 64) : "";
    const feedback = isRecord(body) ? field(body.feedback, 2000) : "";
    if (!id || !feedback) return apiFailure("BAD_REQUEST", "请填写 1–2000 字的实践记录。");
    return practiceResponse(store.saveConversationPracticeFeedback(sessionId, id, feedback));
  });
}

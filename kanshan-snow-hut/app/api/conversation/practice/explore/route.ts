import { attachSessionHeaders, getAnonymousSession } from "@/lib/anonymous-session";
import { apiFailure, apiSuccess, isRecord, readJson } from "@/lib/api-response";
import { store } from "@/lib/store-instance.mjs";
import type { ConversationPractice } from "@/lib/store.mjs";

async function respond(request: Request, action: (sessionId: string, body: unknown) => Response) {
  const session = getAnonymousSession(request);
  let response;
  try {
    response = action(session.id, await readJson(request));
  } catch (error) {
    const code = isRecord(error) ? error.code : undefined;
    if (code === "RATE_LIMITED") response = apiFailure(code, "已有 3 条探索在进行，请等待其中一条返回。", 429);
    else if (code === "INVALID_EXPLORE_ID") response = apiFailure(code, "这轮探索不属于当前实践。", 400);
    else if (code === "EXPLORE_NOT_READY") response = apiFailure(code, "等这轮探索返回后再选卡。", 409);
    else if (code === "CARD_NOT_IN_EXPLORE") response = apiFailure(code, "请选择这轮探索返回的知识卡。", 400);
    else response = apiFailure("SERVER_ERROR", "暂时无法更新实践探索，请重试。", 500);
  }
  return attachSessionHeaders(response, session);
}

function practiceResult(practice: ConversationPractice | null) {
  return practice ? apiSuccess({ practice }) : apiFailure("PRACTICE_NOT_FOUND", "找不到这条实践。", 404);
}

export function POST(request: Request) {
  return respond(request, (sessionId, body) => {
    const id = isRecord(body) && typeof body.id === "string" ? body.id.trim() : "";
    const topic = isRecord(body) && typeof body.topic === "string" ? body.topic.trim() : "";
    if (!id || id.length > 64 || !topic || topic.length > 120) {
      return apiFailure("BAD_REQUEST", "请填写 1–120 字的探索主题。");
    }
    return practiceResult(store.startPracticeExploration(sessionId, id, topic));
  });
}

export function PUT(request: Request) {
  return respond(request, (sessionId, body) => {
    if (!isRecord(body) || typeof body.id !== "string" || !body.id || body.id.length > 64 ||
        typeof body.exploreId !== "string" || !body.exploreId || body.exploreId.length > 64 ||
        !Array.isArray(body.selectedCardIds) || body.selectedCardIds.length > 3 ||
        !body.selectedCardIds.every(id => typeof id === "string" && id.length > 0 && id.length <= 128)) {
      return apiFailure("BAD_REQUEST", "请选择当前探索的最多 3 张知识卡。");
    }
    return practiceResult(store.selectPracticeCards(sessionId, body.id, body.exploreId, body.selectedCardIds));
  });
}

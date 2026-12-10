import { attachSessionHeaders, getAnonymousSession } from "@/lib/anonymous-session";
import { apiFailure, apiSuccess } from "@/lib/api-response";
import { store } from "@/lib/store-instance.mjs";

function respond(request: Request, action: (sessionId: string) => Response) {
  const session = getAnonymousSession(request);
  try {
    return attachSessionHeaders(action(session.id), session);
  } catch {
    return attachSessionHeaders(apiFailure("SERVER_ERROR", "暂时无法处理记忆，请重试。", 500), session);
  }
}

export function GET(request: Request) {
  return respond(request, sessionId => apiSuccess({ memories: store.listAgentMemories(sessionId) }));
}

export function DELETE(request: Request) {
  return respond(request, sessionId => apiSuccess({ deleted: store.clearAgentMemories(sessionId) }));
}

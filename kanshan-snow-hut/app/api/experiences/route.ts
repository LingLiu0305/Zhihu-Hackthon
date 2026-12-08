import { apiSuccess } from "@/lib/api-response";
import { experienceHistory } from "@/lib/experiences";
import { sessionRoute } from "@/lib/session-route";

export function GET(request: Request) {
  return sessionRoute(request, sessionId => apiSuccess(experienceHistory(sessionId)));
}

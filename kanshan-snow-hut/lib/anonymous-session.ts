import { randomUUID } from "node:crypto";

const cookieName = "kanshan_session";
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type AnonymousSession = {
  id: string;
  setCookie?: string;
};

export function getAnonymousSession(request: Request): AnonymousSession {
  const cookieHeader = request.headers.get("cookie") ?? "";
  const cookie = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${cookieName}=`));
  const candidate = cookie?.slice(cookieName.length + 1);

  if (candidate && uuidPattern.test(candidate)) {
    return { id: candidate };
  }

  const id = randomUUID();
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return {
    id,
    setCookie: `${cookieName}=${id}; Max-Age=2592000; HttpOnly; SameSite=Lax; Path=/${secure}`,
  };
}

export function attachSessionHeaders(
  response: Response,
  session: AnonymousSession,
): Response {
  response.headers.set("Cache-Control", "private, no-store");
  if (session.setCookie) {
    response.headers.append("Set-Cookie", session.setCookie);
  }
  return response;
}

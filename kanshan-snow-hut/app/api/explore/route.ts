import { attachSessionHeaders, getAnonymousSession } from "@/lib/anonymous-session";
import { acceptExplore } from "@/lib/explore-queue.mjs";
import { store } from "@/lib/store-instance.mjs";

export async function POST(request: Request) {
  const session = getAnonymousSession(request);
  const response = await acceptExplore(request, session.id, store);
  return attachSessionHeaders(response, session);
}

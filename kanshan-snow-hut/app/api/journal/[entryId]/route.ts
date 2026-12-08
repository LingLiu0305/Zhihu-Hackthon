import { apiSuccess } from "@/lib/api-response";
import { objectBody, RouteError, sessionRoute, textField } from "@/lib/session-route";
import { store } from "@/lib/store-instance.mjs";

type Context = { params: Promise<{ entryId: string }> };

export function PATCH(request: Request, { params }: Context) {
  return sessionRoute(request, async sessionId => {
    const id = textField((await params).entryId, "entryId", 128);
    const body = await objectBody(request);
    const patch: Record<string, string> = {};
    if (body.summary !== undefined) {
      patch.summary = textField(body.summary, "summary", 2000);
      patch.analysis = patch.summary;
    }
    if (body.privateNote !== undefined) patch.privateNote = textField(body.privateNote, "privateNote", 4000, true);
    if (!Object.keys(patch).length) throw new RouteError("请选择要修改的手帐字段。");
    const entry = store.updateJournalEntry(sessionId, id, patch);
    if (!entry) throw new RouteError("找不到这条手帐。", 404, "JOURNAL_NOT_FOUND");
    return apiSuccess({ entry });
  });
}

export function DELETE(request: Request, { params }: Context) {
  return sessionRoute(request, async sessionId => {
    const id = textField((await params).entryId, "entryId", 128);
    if (!store.deleteJournalEntry(sessionId, id)) throw new RouteError("找不到这条手帐。", 404, "JOURNAL_NOT_FOUND");
    return apiSuccess({ deleted: true });
  });
}

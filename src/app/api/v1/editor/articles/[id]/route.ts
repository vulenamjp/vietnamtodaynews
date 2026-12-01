import { readJson, withEditor } from "@/app/api/v1/editor/editor-handler";
import { editorArticleStatus, editorUpdateDraft } from "@/server/api/editor-api";

/** GET /api/v1/editor/articles/{id} — status, missing fields, rejection reason (US-74). */
export async function GET(request: Request, { params }: RouteContext<"/api/v1/editor/articles/[id]">) {
  const { id } = await params;
  return withEditor(request, (ctx, actor) => editorArticleStatus(ctx, actor, id));
}

/** PATCH /api/v1/editor/articles/{id} — update a draft; only the fields sent change. */
export async function PATCH(request: Request, { params }: RouteContext<"/api/v1/editor/articles/[id]">) {
  const { id } = await params;
  const body = await readJson(request);
  return withEditor(request, (ctx, actor) => editorUpdateDraft(ctx, actor, id, body));
}

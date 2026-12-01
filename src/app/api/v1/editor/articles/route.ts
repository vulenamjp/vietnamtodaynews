import { readJson, withEditor } from "@/app/api/v1/editor/editor-handler";
import { editorCreateDraft, editorListMine } from "@/server/api/editor-api";

/** GET /api/v1/editor/articles?status=&page= — the token owner's articles (US-74). */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  return withEditor(request, (ctx, actor) => editorListMine(ctx, actor, { status: params.get("status"), page: params.get("page") }));
}

/** POST /api/v1/editor/articles — create a draft (flagged AI-assisted). */
export async function POST(request: Request) {
  const body = await readJson(request);
  return withEditor(request, (ctx, actor) => editorCreateDraft(ctx, actor, body), 201);
}

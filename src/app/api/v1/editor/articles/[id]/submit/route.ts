import { withEditor } from "@/app/api/v1/editor/editor-handler";
import { editorSubmit } from "@/server/api/editor-api";

/** POST /api/v1/editor/articles/{id}/submit — send the draft to review. Publishing stays with the reviewers. */
export async function POST(request: Request, { params }: RouteContext<"/api/v1/editor/articles/[id]/submit">) {
  const { id } = await params;
  return withEditor(request, (ctx, actor) => editorSubmit(ctx, actor, id));
}

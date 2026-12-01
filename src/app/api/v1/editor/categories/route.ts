import { withEditor } from "@/app/api/v1/editor/editor-handler";
import { editorCategories } from "@/server/api/editor-api";

/** GET /api/v1/editor/categories — categories and their sub-topics for a draft (US-74). */
export async function GET(request: Request) {
  return withEditor(request, (ctx, actor) => ({ items: editorCategories(ctx, actor) }));
}

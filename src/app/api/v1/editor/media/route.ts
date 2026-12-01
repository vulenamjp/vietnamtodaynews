import { json, withEditor } from "@/app/api/v1/editor/editor-handler";
import { uploadImage } from "@/server/articles/media";

/** POST /api/v1/editor/media (multipart `file`) — upload a cover or in-article image; returns its public URL (US-74). */
export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return json({ error: "画像ファイル（file）を送信してください。", code: "no_file" }, 400);
  const bytes = new Uint8Array(await file.arrayBuffer());
  return withEditor(request, (ctx, actor) => uploadImage(ctx, actor, bytes), 201);
}

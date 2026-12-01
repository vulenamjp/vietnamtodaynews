import { uploadImage } from "@/server/articles/media";
import { isAppError } from "@/server/errors";
import { getCurrentActor, getRequestContext } from "@/server/request";

/**
 * Image upload for the article editor. Authorization (author roles, 403 +
 * audit) happens in `uploadImage`; this handler only parses the request.
 */
export async function POST(request: Request) {
  // Same-origin only: the session cookie is SameSite=Lax, and this also rejects cross-site form posts.
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== new URL(request.url).host) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return Response.json({ error: "画像ファイルを選択してください。" }, { status: 400 });

  try {
    const result = await uploadImage(await getRequestContext(), await getCurrentActor(), new Uint8Array(await file.arrayBuffer()));
    return Response.json(result, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (isAppError(error)) return Response.json({ error: error.message }, { status: error.status });
    console.error(error);
    return Response.json({ error: "アップロードに失敗しました。" }, { status: 500 });
  }
}

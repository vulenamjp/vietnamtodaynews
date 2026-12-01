import { handlePublicGet, methodNotAllowed, preflight } from "@/app/api/v1/public-api";
import { getPublicArticle } from "@/server/api/public-articles";

/** GET /api/v1/articles/{slug} — metadata only, 404 unless published (US-68). */
export async function GET(_request: Request, { params }: RouteContext<"/api/v1/articles/[slug]">) {
  const { slug } = await params;
  return handlePublicGet((ctx) => getPublicArticle(ctx, slug));
}

export const OPTIONS = preflight;
export const POST = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;

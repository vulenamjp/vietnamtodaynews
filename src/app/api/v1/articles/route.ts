import { handlePublicGet, methodNotAllowed, preflight } from "@/app/api/v1/public-api";
import { listPublicArticles } from "@/server/api/public-articles";

/** GET /api/v1/articles?page=&pageSize=&category=&q= (US-68). */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  return handlePublicGet((ctx) =>
    listPublicArticles(ctx, { page: params.get("page"), pageSize: params.get("pageSize"), category: params.get("category"), q: params.get("q") })
  );
}

export const OPTIONS = preflight;
export const POST = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;

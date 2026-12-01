import "server-only";

import { getConfig } from "@/server/config";
import { isAppError } from "@/server/errors";
import { hitRateLimit } from "@/server/rate-limit";
import { getRequestContext } from "@/server/request";
import type { ServiceContext } from "@/server/context";

/** Shared plumbing for the public read-only API (US-68). */

const baseHeaders = {
  "Access-Control-Allow-Origin": "*",
  "X-Content-Type-Options": "nosniff",
};

export async function handlePublicGet(work: (ctx: ServiceContext) => unknown | null): Promise<Response> {
  const ctx = await getRequestContext();
  const { ratePerMinute, cacheSeconds } = getConfig().publicApi;
  const limit = hitRateLimit(ctx.db, `api:ip:${ctx.ip ?? "unknown"}`, ratePerMinute, 60 * 1000, ctx.now);
  if (!limit.allowed) {
    return Response.json(
      { error: "Too many requests." },
      { status: 429, headers: { ...baseHeaders, "Retry-After": String(limit.retryAfterSeconds), "Cache-Control": "no-store" } }
    );
  }
  try {
    const body = work(ctx);
    if (body === null) return Response.json({ error: "Not found." }, { status: 404, headers: { ...baseHeaders, "Cache-Control": `public, max-age=${cacheSeconds}` } });
    // Metadata only, identical for every caller: safe for shared caches (AC-68.06).
    return Response.json(body, { headers: { ...baseHeaders, "Cache-Control": `public, max-age=${cacheSeconds}` } });
  } catch (error) {
    if (isAppError(error)) return Response.json({ error: error.message }, { status: error.status, headers: { ...baseHeaders, "Cache-Control": "no-store" } });
    throw error;
  }
}

/** Every write method answers 405 (AC-68.05). */
export function methodNotAllowed(): Response {
  return Response.json({ error: "This API is read-only." }, { status: 405, headers: { ...baseHeaders, Allow: "GET, HEAD, OPTIONS" } });
}

export function preflight(): Response {
  return new Response(null, {
    status: 204,
    headers: { ...baseHeaders, "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS", "Access-Control-Max-Age": "86400" },
  });
}

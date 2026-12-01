import "server-only";

import type { Actor } from "@/server/auth/actor";
import { resolveApiToken } from "@/server/api-tokens/api-tokens";
import type { ServiceContext } from "@/server/context";
import { isAppError } from "@/server/errors";
import { hitRateLimit } from "@/server/rate-limit";
import { getRequestContext } from "@/server/request";

/**
 * Shared plumbing for the editor API (US-74): `Authorization: Bearer vtn_…`,
 * per-token rate limit, JSON errors. No cookies and no CORS — callers are
 * tools such as the MCP server, not browsers.
 */

const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
const MINUTE = 60 * 1000;

export const json = (body: unknown, status = 200, extra: Record<string, string> = {}) => Response.json(body, { status, headers: { ...headers, ...extra } });

export async function withEditor(request: Request, work: (ctx: ServiceContext, actor: Actor) => Promise<unknown> | unknown, okStatus = 200): Promise<Response> {
  const ctx = await getRequestContext();
  const rate = ctx.config.editorApi.ratePerMinute;
  const bearer = request.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  const resolved = resolveApiToken(ctx.db, bearer, ctx.now);

  if (!resolved) {
    // Failed authentications are limited per client IP, so tokens cannot be guessed at speed.
    const limit = hitRateLimit(ctx.db, `editor-api:fail:${ctx.ip ?? "unknown"}`, rate, MINUTE, ctx.now);
    if (!limit.allowed) return json({ error: "Too many requests." }, 429, { "Retry-After": String(limit.retryAfterSeconds) });
    return json({ error: "APIトークンが無効か、期限切れです。", code: "unauthenticated" }, 401, { "WWW-Authenticate": 'Bearer realm="vtn-editor"' });
  }

  const limit = hitRateLimit(ctx.db, `editor-api:token:${resolved.token.id}`, rate, MINUTE, ctx.now);
  if (!limit.allowed) return json({ error: "Too many requests." }, 429, { "Retry-After": String(limit.retryAfterSeconds) });

  const actor: Actor = { kind: "user", user: resolved.user, sessionId: null };
  try {
    return json(await work(ctx, actor), okStatus);
  } catch (error) {
    if (isAppError(error)) return json({ error: error.message, code: error.reason ?? error.code, fields: error.fields }, error.status);
    console.error(error);
    return json({ error: "サーバーでエラーが発生しました。" }, 500);
  }
}

/** The JSON body, or a value that parseArticleInput rejects with a clear message. */
export async function readJson(request: Request): Promise<unknown> {
  return request.json().catch(() => null);
}

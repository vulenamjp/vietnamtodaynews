import { getConfig } from "@/server/config";
import { getLocalContentStore } from "@/server/storage";

/**
 * Development stand-in for the private CDN bucket (US-53, AC-53.09).
 * It behaves like the real bucket: no/invalid/expired signature → 403.
 * The application itself never calls this over HTTP — the server reads
 * content in-process through the storage service — it exists so the
 * bucket contract can be checked from outside. Disabled in production.
 */
export async function GET(request: Request, ctx: RouteContext<"/dev-cdn/[...key]">) {
  const config = getConfig();
  if (config.env === "production" || config.contentStore.driver !== "local") {
    return new Response("Not Found", { status: 404 });
  }

  const { key } = await ctx.params;
  const { searchParams } = new URL(request.url);
  const result = await getLocalContentStore().readByKey(
    key.join("/"),
    searchParams.get("exp"),
    searchParams.get("sig")
  );

  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  if (result.status === 200) {
    return new Response(result.html, { status: 200, headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } });
  }
  if (result.status === 404) return new Response("Not Found", { status: 404, headers });
  return new Response("Forbidden", { status: 403, headers });
}

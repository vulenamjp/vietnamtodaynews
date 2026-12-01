import { getConfig } from "@/server/config";
import { getDb } from "@/server/db/client";
import { listNewsSitemapEntries, renderNewsSitemap } from "@/server/seo/sitemaps";

export const dynamic = "force-dynamic";

/** Google News sitemap (US-44): published articles of the last 2 days, rebuilt on every request. */
export function GET() {
  const xml = renderNewsSitemap(listNewsSitemapEntries(getDb(), new Date()), getConfig().appBaseUrl);
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=60" } });
}

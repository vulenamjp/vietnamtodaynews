import type { MetadataRoute } from "next";

import { getConfig } from "@/server/config";
import { getDb } from "@/server/db/client";
import { listSitemapEntries } from "@/server/seo/sitemaps";

// Built from the DB on every request, so publish / unpublish / delete / revision
// publish show up immediately (AC-44.07).
export const dynamic = "force-dynamic";

/** sitemap.xml — published articles and sections (AC-44.06), plus the exchange-rate table (AC-70.06). */
export default function sitemap(): MetadataRoute.Sitemap {
  const base = getConfig().appBaseUrl;
  const { articles, categories } = listSitemapEntries(getDb());
  return [
    { url: `${base}/`, changeFrequency: "hourly", priority: 1 },
    { url: `${base}/markets/fx`, changeFrequency: "daily", priority: 0.5 },
    ...categories.map((c) => ({ url: `${base}/category/${c.slug}`, changeFrequency: "hourly" as const, priority: 0.7 })),
    ...articles.map((a) => ({ url: `${base}/articles/${encodeURIComponent(a.slug)}`, lastModified: a.updatedAt ?? a.publishedAt, priority: 0.6 })),
  ];
}

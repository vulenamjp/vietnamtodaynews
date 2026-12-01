import "server-only";

import { and, desc, eq, gt } from "drizzle-orm";

import type { Db } from "@/server/db/client";
import { articles, categories } from "@/server/db/schema";

/** Published articles only — nothing else ever reaches a sitemap (AC-44.06). */
export function listSitemapEntries(db: Pick<Db, "select">) {
  return {
    articles: db
      .select({ slug: articles.slug, publishedAt: articles.originalPublishedAt, updatedAt: articles.updatedAt })
      .from(articles)
      .where(eq(articles.status, "published"))
      .orderBy(desc(articles.originalPublishedAt))
      .all()
      .map((a) => ({ ...a, publishedAt: a.publishedAt ?? new Date(0) })),
    categories: db.select({ slug: categories.slug }).from(categories).all(),
  };
}

/** Google News sitemap: published articles of the last 2 days. */
export function listNewsSitemapEntries(db: Pick<Db, "select">, now: Date) {
  const since = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);
  return db
    .select({ slug: articles.slug, title: articles.title, publishedAt: articles.originalPublishedAt })
    .from(articles)
    .where(and(eq(articles.status, "published"), gt(articles.originalPublishedAt, since)))
    .orderBy(desc(articles.originalPublishedAt))
    .limit(1000)
    .all();
}

const xmlEscape = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

export function renderNewsSitemap(entries: ReturnType<typeof listNewsSitemapEntries>, baseUrl: string): string {
  const items = entries
    .map(
      (e) => `  <url>
    <loc>${xmlEscape(`${baseUrl}/articles/${encodeURIComponent(e.slug)}`)}</loc>
    <news:news>
      <news:publication><news:name>Vietnam Today News</news:name><news:language>ja</news:language></news:publication>
      <news:publication_date>${(e.publishedAt ?? new Date(0)).toISOString()}</news:publication_date>
      <news:title>${xmlEscape(e.title)}</news:title>
    </news:news>
  </url>`
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${items}
</urlset>
`;
}

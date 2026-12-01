import "server-only";

import { and, count, desc, eq, sql, type SQL } from "drizzle-orm";

import type { ServiceContext } from "@/server/context";
import { articles, categories } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { windowsInEffect } from "@/server/reading/reading";
import { absoluteUrl, articleUrl } from "@/server/seo/article-seo";

/**
 * Public read-only article API (US-68): published article **metadata only**.
 * The body is never read here, so nothing behind the paywall can leak
 * (AC-68.03). Responses are safe for shared caches (AC-68.06).
 */

export type PublicArticle = {
  slug: string;
  url: string;
  title: string;
  sapo: string | null;
  category: { slug: string; name: string } | null;
  topic: string | null;
  publishedAt: string;
  updatedAt: string;
  coverImage: { url: string; alt: string } | null;
  isAccessibleForFree: boolean;
};

export type PublicArticleList = { items: PublicArticle[]; total: number; page: number; pageSize: number };

const columns = {
  id: articles.id,
  slug: articles.slug,
  title: articles.title,
  sapo: articles.sapo,
  topic: articles.topic,
  cover: articles.coverImageUrl,
  coverAlt: articles.coverImageAlt,
  publishedAt: articles.originalPublishedAt,
  updatedAt: articles.updatedAt,
  categorySlug: categories.slug,
  categoryName: categories.name,
};

type Row = {
  id: string;
  slug: string;
  title: string;
  sapo: string | null;
  topic: string | null;
  cover: string | null;
  coverAlt: string | null;
  publishedAt: Date | null;
  updatedAt: Date | null;
  categorySlug: string | null;
  categoryName: string | null;
};

function toPublic(ctx: Pick<ServiceContext, "config">, row: Row, unlocked: boolean): PublicArticle {
  const base = ctx.config.appBaseUrl;
  return {
    slug: row.slug,
    url: articleUrl(base, row.slug),
    title: row.title,
    sapo: row.sapo,
    category: row.categorySlug && row.categoryName ? { slug: row.categorySlug, name: row.categoryName } : null,
    topic: row.topic,
    publishedAt: (row.publishedAt ?? row.updatedAt ?? new Date(0)).toISOString(),
    updatedAt: (row.updatedAt ?? row.publishedAt ?? new Date(0)).toISOString(),
    coverImage: row.cover ? { url: absoluteUrl(base, row.cover), alt: row.coverAlt ?? "" } : null,
    isAccessibleForFree: unlocked,
  };
}

const positiveInt = (value: string | null | undefined, fallback: number) => {
  if (value === null || value === undefined || value === "") return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) throw new AppError("validation", "page and pageSize must be positive integers.", "invalid_paging");
  return n;
};

export function listPublicArticles(
  ctx: Pick<ServiceContext, "db" | "now" | "config">,
  params: { page?: string | null; pageSize?: string | null; category?: string | null; q?: string | null }
): PublicArticleList {
  const { pageSize: defaultSize, maxPageSize } = ctx.config.publicApi;
  const page = positiveInt(params.page, 1);
  const pageSize = Math.min(positiveInt(params.pageSize, defaultSize), maxPageSize);

  const conditions: SQL[] = [eq(articles.status, "published")];
  if (params.category) conditions.push(eq(categories.slug, params.category));
  const q = (params.q ?? "").replace(/\s+/g, " ").trim().slice(0, 100);
  if (q) {
    // Title keyword, same rule as US-46: case-insensitive substring.
    conditions.push(sql`lower(${articles.title}) LIKE ${`%${q.toLowerCase().replace(/[%_\\]/g, (c) => `\\${c}`)}%`} ESCAPE '\\'`);
  }
  const where = and(...conditions);

  const rows = ctx.db
    .select(columns)
    .from(articles)
    .leftJoin(categories, eq(categories.id, articles.categoryId))
    .where(where)
    .orderBy(desc(articles.originalPublishedAt), desc(articles.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize)
    .all();
  const [{ total }] = ctx.db.select({ total: count() }).from(articles).leftJoin(categories, eq(categories.id, articles.categoryId)).where(where).all();
  const open = windowsInEffect(ctx.db, rows.map((r) => r.id), ctx.now);
  return { items: rows.map((r) => toPublic(ctx, r, open.has(r.id))), total, page, pageSize };
}

/** One published article, or null for every other state (AC-68.04). */
export function getPublicArticle(ctx: Pick<ServiceContext, "db" | "now" | "config">, slug: string): PublicArticle | null {
  const row = ctx.db
    .select(columns)
    .from(articles)
    .leftJoin(categories, eq(categories.id, articles.categoryId))
    .where(and(eq(articles.slug, slug), eq(articles.status, "published")))
    .get();
  if (!row) return null;
  return toPublic(ctx, row, windowsInEffect(ctx.db, [row.id], ctx.now).has(row.id));
}

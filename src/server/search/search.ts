import "server-only";

import { and, count, desc, eq, gte, lte, sql, type SQL } from "drizzle-orm";

import { recordPermissionDenied } from "@/server/audit/audit-log";
import { toAuditActor, type Actor } from "@/server/auth/actor";
import type { ServiceContext } from "@/server/context";
import { articles, categories, subscriptions, type Role } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { jstToday } from "@/server/plans/dates";
import { freeForMembers } from "@/server/reading/reading";
import { parseJstInput } from "@/lib/jst";

/**
 * Search (US-46, US-48).
 *
 * - Title search: everyone, titles of published articles only, results carry
 *   public metadata only — never a body excerpt (AC-46.02/05).
 * - Content search: members with a plan in effect and editorial roles only.
 *   Anyone else gets 403 + audit, anonymous included (AC-48.03, AC-47.09).
 *   Uses the FTS5 trigram index, which holds published articles only.
 * - Both match substrings, so Japanese needs no spaces (AC-46.03, AC-48.06).
 */

const editorialRoles: readonly Role[] = ["system-admin", "admin", "reviewer", "reporter"];

export type SearchQuery = {
  q: string;
  categoryId?: string;
  /** JST dates `YYYY-MM-DD`, inclusive. */
  from?: string;
  to?: string;
  /** Content search only; title search is always newest first. */
  sort?: "newest" | "relevance";
  page?: number;
  pageSize?: number;
};

export type SearchHit = {
  id: string;
  slug: string;
  title: string;
  sapo: string | null;
  categoryName: string | null;
  image: string | null;
  imageAlt: string;
  publishedAt: Date;
  /** Content search only: escaped text with the keyword in <mark>. */
  excerptHtml?: string;
};

export type SearchResult = { hits: SearchHit[]; total: number; page: number; pageSize: number };

const MAX_QUERY = 100;

function cleanQuery(q: string): string {
  const value = (q ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_QUERY);
  if (!value) throw new AppError("validation", "検索キーワードを入力してください。", "empty_query", { q: "キーワードを入力してください。" });
  return value;
}

/** Inclusive JST date range → instants. Malformed dates are ignored. */
function dateRange(from?: string, to?: string): { from: Date | null; to: Date | null } {
  const start = from ? parseJstInput(`${from}T00:00`) : null;
  const endDay = to ? parseJstInput(`${to}T00:00`) : null;
  return { from: start, to: endDay ? new Date(endDay.getTime() + 24 * 60 * 60 * 1000 - 1) : null };
}

const likePattern = (value: string) => `%${value.toLowerCase().replace(/[%_\\]/g, (c) => `\\${c}`)}%`;

// ---------------------------------------------------------------------------
// US-46 title search — everyone
// ---------------------------------------------------------------------------

export function searchTitles(ctx: Pick<ServiceContext, "db">, query: SearchQuery): SearchResult {
  const q = cleanQuery(query.q);
  const range = dateRange(query.from, query.to);
  const conditions: SQL[] = [eq(articles.status, "published"), sql`lower(${articles.title}) LIKE ${likePattern(q)} ESCAPE '\\'`];
  if (query.categoryId) conditions.push(eq(articles.categoryId, query.categoryId));
  if (range.from) conditions.push(gte(articles.originalPublishedAt, range.from));
  if (range.to) conditions.push(lte(articles.originalPublishedAt, range.to));
  const where = and(...conditions);
  const pageSize = query.pageSize ?? 10;
  const page = Math.max(1, Math.floor(query.page ?? 1));

  const rows = ctx.db
    .select({
      id: articles.id,
      slug: articles.slug,
      title: articles.title,
      sapo: articles.sapo,
      categoryName: categories.name,
      image: articles.coverImageUrl,
      imageAlt: articles.coverImageAlt,
      publishedAt: articles.originalPublishedAt,
    })
    .from(articles)
    .leftJoin(categories, eq(categories.id, articles.categoryId))
    .where(where)
    .orderBy(desc(articles.originalPublishedAt), desc(articles.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize)
    .all();
  const [{ total }] = ctx.db.select({ total: count() }).from(articles).where(where).all();
  return {
    hits: rows.map((r) => ({ ...r, imageAlt: r.imageAlt ?? "", publishedAt: r.publishedAt ?? new Date(0) })),
    total,
    page,
    pageSize,
  };
}

// ---------------------------------------------------------------------------
// US-48 content search — plan in effect or editorial role
// ---------------------------------------------------------------------------

/**
 * PERM-02: editorial roles, or a member whose plan is in effect today (checked in the DB each time).
 * In the free-for-members mode any verified member may search bodies too.
 */
export function canSearchContent(ctx: Pick<ServiceContext, "db" | "now" | "config">, actor: Actor): boolean {
  if (actor.kind === "anonymous") return false;
  if (editorialRoles.includes(actor.user.role)) return true;
  if (freeForMembers(ctx.config)) return actor.user.emailVerifiedAt != null;
  const plan = ctx.db.select().from(subscriptions).where(eq(subscriptions.userId, actor.user.id)).get();
  return plan?.status === "active" && plan.expiresOn >= jstToday(ctx.now);
}

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Text around the first match, HTML-escaped, every match wrapped in <mark> (AC-48.05). */
export function buildExcerpt(body: string, q: string, before = 40, after = 80): string {
  const lowerBody = body.toLowerCase();
  const lowerQ = q.toLowerCase();
  const at = lowerBody.indexOf(lowerQ);
  const start = at < 0 ? 0 : Math.max(0, at - before);
  const end = at < 0 ? Math.min(body.length, before + after) : Math.min(body.length, at + q.length + after);
  const slice = body.slice(start, end);
  const parts: string[] = [];
  let cursor = 0;
  const lowerSlice = slice.toLowerCase();
  for (let i = lowerSlice.indexOf(lowerQ); i >= 0 && lowerQ; i = lowerSlice.indexOf(lowerQ, i + lowerQ.length)) {
    parts.push(escapeHtml(slice.slice(cursor, i)), `<mark>${escapeHtml(slice.slice(i, i + q.length))}</mark>`);
    cursor = i + q.length;
  }
  parts.push(escapeHtml(slice.slice(cursor)));
  return `${start > 0 ? "…" : ""}${parts.join("")}${end < body.length ? "…" : ""}`;
}

type FtsRow = {
  id: string;
  slug: string;
  title: string;
  sapo: string | null;
  categoryName: string | null;
  image: string | null;
  imageAlt: string | null;
  publishedAt: number | null;
  body: string;
};

export function searchContent(ctx: ServiceContext, actor: Actor, query: SearchQuery): SearchResult {
  if (!canSearchContent(ctx, actor)) {
    recordPermissionDenied(ctx.db, { actor: toAuditActor(actor), attemptedAction: "search.content", target: { type: "search" }, ip: ctx.ip, at: ctx.now });
    throw new AppError("forbidden", "本文検索は電子版スタンダードのご契約者がご利用いただけます。", "plan_required");
  }
  const q = cleanQuery(query.q);
  const range = dateRange(query.from, query.to);
  const graphemes = [...new Intl.Segmenter("ja", { granularity: "grapheme" }).segment(q)].length;
  // The trigram index needs ≥ 3 characters; shorter keywords fall back to a substring scan of the index.
  const match =
    graphemes >= 3
      ? sql`articles_fts MATCH ${`"${q.replace(/"/g, '""')}"`}`
      : sql`(lower(articles_fts.title) LIKE ${likePattern(q)} ESCAPE '\\' OR lower(articles_fts.body) LIKE ${likePattern(q)} ESCAPE '\\')`;

  const filters: SQL[] = [sql`a.status = 'published'`];
  if (query.categoryId) filters.push(sql`a.category_id = ${query.categoryId}`);
  if (range.from) filters.push(sql`a.original_published_at >= ${range.from.getTime()}`);
  if (range.to) filters.push(sql`a.original_published_at <= ${range.to.getTime()}`);
  const where = sql.join([match, ...filters], sql` AND `);
  const order = query.sort === "newest" || graphemes < 3 ? sql`a.original_published_at DESC` : sql`bm25(articles_fts) ASC, a.original_published_at DESC`;

  const pageSize = query.pageSize ?? 10;
  const page = Math.max(1, Math.floor(query.page ?? 1));
  const rows = ctx.db.all<FtsRow>(sql`
    SELECT a.id AS id, a.slug AS slug, a.title AS title, a.sapo AS sapo, c.name AS categoryName,
           a.cover_image_url AS image, a.cover_image_alt AS imageAlt, a.original_published_at AS publishedAt,
           articles_fts.body AS body
    FROM articles_fts
    JOIN articles a ON a.id = articles_fts.article_id
    LEFT JOIN categories c ON c.id = a.category_id
    WHERE ${where}
    ORDER BY ${order}
    LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`);
  const [{ total }] = ctx.db.all<{ total: number }>(sql`
    SELECT count(*) AS total FROM articles_fts JOIN articles a ON a.id = articles_fts.article_id WHERE ${where}`);

  return {
    hits: rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      title: r.title,
      sapo: r.sapo,
      categoryName: r.categoryName,
      image: r.image,
      imageAlt: r.imageAlt ?? "",
      publishedAt: new Date(r.publishedAt ?? 0),
      excerptHtml: buildExcerpt(r.body, q),
    })),
    total,
    page,
    pageSize,
  };
}

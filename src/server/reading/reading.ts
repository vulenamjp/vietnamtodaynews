import "server-only";

import { and, count, desc, eq, gt, inArray, isNull, lte, sql, type SQL } from "drizzle-orm";

import { recordPermissionDenied } from "@/server/audit/audit-log";
import { toAuditActor, type Actor } from "@/server/auth/actor";
import { buildPreview } from "@/server/content/preview";
import { sanitizeArticleHtml } from "@/server/content/sanitize";
import type { AppConfig } from "@/server/config";
import { contentStoreOf, type ServiceContext } from "@/server/context";
import type { Db } from "@/server/db/client";
import {
  articles,
  categories,
  savedArticles,
  subscriptions,
  unlockWindows,
  users,
  type Article,
  type Role,
} from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { jstToday } from "@/server/plans/dates";
import type { SeoArticle } from "@/server/seo/article-seo";

/**
 * Reader side (US-40, US-41, US-42, US-43, US-47).
 *
 * Only `published` articles exist for readers: every query here filters on
 * it, and an article in any other state is a 404 (TRANS-19). Reading rights
 * are computed from the plan row in the DB on every request (AC-41.07); the
 * body file is read only for a published article on its own page, never for
 * lists (AC-42.08) and never for unpublished articles (AC-34.07).
 *
 * The locked part of a body never leaves this module: callers receive either
 * the full sanitized HTML or the preview cut (AC-40.11).
 */

const editorialRoles: readonly Role[] = ["system-admin", "admin", "reviewer", "reporter"];

export type ReadingRight =
  | { full: true; reason: "editorial" | "member" | "premium" | "within_paid_period" | "unlocked" }
  | { full: false; reason: "anonymous" | "unverified" | "no_plan" | "after_paid_period" };

/**
 * The paywall call to action that fits the reader (AC-40.13, AC-47.07).
 * "register" / "verify" belong to the free-for-members mode.
 */
export type PaywallCta = "register" | "verify" | "signup" | "subscribe" | "renew";

/** True while every verified member reads full articles for free (ACCESS_MODE=members). */
export const freeForMembers = (config: Pick<AppConfig, "access">): boolean => config.access.mode === "members";

/** A member account whose email address is confirmed. */
const isVerified = (actor: Actor) => actor.kind === "user" && actor.user.emailVerifiedAt != null;

/** JST calendar date of an instant. */
const jstDate = (date: Date) => jstToday(date);

/**
 * Reading rights for one published article (section 7.2, US-41, US-47):
 * editorial roles and plans in effect read everything; an expired plan reads
 * articles whose ORIGINAL publish date ≤ the expiry date; a cancelled plan
 * counts as expired on the cancellation date (ASM-03, confirmed);
 * the unlock window opens the article to everyone.
 * In the free-for-members mode a verified email is all it takes.
 */
export function readingRight(
  ctx: Pick<ServiceContext, "db" | "now" | "config">,
  actor: Actor,
  article: Pick<Article, "status" | "originalPublishedAt">,
  unlocked: boolean
): ReadingRight {
  if (actor.kind === "user" && editorialRoles.includes(actor.user.role)) return { full: true, reason: "editorial" };
  if (unlocked) return { full: true, reason: "unlocked" };
  if (actor.kind === "anonymous") return { full: false, reason: "anonymous" };
  if (freeForMembers(ctx.config)) return isVerified(actor) ? { full: true, reason: "member" } : { full: false, reason: "unverified" };

  const plan = ctx.db.select().from(subscriptions).where(eq(subscriptions.userId, actor.user.id)).get();
  if (!plan) return { full: false, reason: "no_plan" };
  const today = jstToday(ctx.now);
  if (plan.status === "active" && plan.expiresOn >= today) return { full: true, reason: "premium" };

  // Expired (by status or by date) or cancelled: the paid period ends on this date.
  const paidUntil = plan.status === "cancelled" ? (plan.cancelledOn ?? plan.expiresOn) : plan.expiresOn;
  const published = article.originalPublishedAt ? jstDate(article.originalPublishedAt) : null;
  if (published && published <= paidUntil) return { full: true, reason: "within_paid_period" };
  return { full: false, reason: "after_paid_period" };
}

export function paywallCta(right: ReadingRight, config: Pick<AppConfig, "access">): PaywallCta | null {
  if (right.full) return null;
  if (right.reason === "unverified") return "verify";
  if (right.reason === "anonymous") return freeForMembers(config) ? "register" : "signup";
  return right.reason === "after_paid_period" ? "renew" : "subscribe";
}

export function windowsInEffect(db: Pick<Db, "select">, articleIds: string[], now: Date): Set<string> {
  if (articleIds.length === 0) return new Set();
  const rows = db
    .select({ articleId: unlockWindows.articleId })
    .from(unlockWindows)
    .where(and(inArray(unlockWindows.articleId, articleIds), isNull(unlockWindows.cancelledAt), lte(unlockWindows.startsAt, now), gt(unlockWindows.endsAt, now)))
    .all();
  return new Set(rows.map((r) => r.articleId));
}

// ---------------------------------------------------------------------------
// Article page (US-40, US-41, US-47)
// ---------------------------------------------------------------------------

export type ArticlePage = {
  id: string;
  slug: string;
  title: string;
  sapo: string | null;
  categoryId: string | null;
  categoryName: string | null;
  categorySlug: string | null;
  topic: string | null;
  keywords: string[];
  readingTimeMinutes: number | null;
  cover: { url: string; alt: string; caption: string | null } | null;
  authorLabel: string;
  originalPublishedAt: Date;
  updatedAt: Date | null;
  /** Sanitized HTML that this reader may see: the full body or the preview only. */
  html: string;
  right: ReadingRight;
  cta: PaywallCta | null;
  unlocked: boolean;
  preview: { totalChars: number; previewChars: number } | null;
  saved: boolean;
};

export async function getArticlePage(ctx: ServiceContext, actor: Actor, slug: string): Promise<ArticlePage | null> {
  const row = ctx.db
    .select({ article: articles, categoryName: categories.name, categorySlug: categories.slug, author: users })
    .from(articles)
    .leftJoin(categories, eq(categories.id, articles.categoryId))
    .innerJoin(users, eq(users.id, articles.authorId))
    .where(and(eq(articles.slug, slug), eq(articles.status, "published")))
    .get();
  if (!row) return null;
  const { article } = row;

  // The query already guarantees `published`, so an open window is all it takes (US-37).
  const unlocked = windowsInEffect(ctx.db, [article.id], ctx.now).has(article.id);
  const right = readingRight(ctx, actor, article, unlocked);
  const body = article.contentKey ? await contentStoreOf(ctx).get(article.contentKey) : "";
  const preview = right.full ? null : buildPreview(body, ctx.config.preview);

  return {
    id: article.id,
    slug: article.slug,
    title: article.title,
    sapo: article.sapo,
    categoryId: article.categoryId,
    categoryName: row.categoryName,
    categorySlug: row.categorySlug,
    topic: article.topic,
    keywords: article.keywords,
    readingTimeMinutes: article.readingTimeMinutes,
    cover: article.coverImageUrl ? { url: article.coverImageUrl, alt: article.coverImageAlt ?? "", caption: article.coverImageCaption } : null,
    authorLabel: row.author.displayName ?? "編集部",
    originalPublishedAt: article.originalPublishedAt ?? article.publishedAt ?? article.createdAt,
    updatedAt: article.updatedAt,
    html: preview ? preview.html : sanitizeArticleHtml(body),
    right,
    cta: paywallCta(right, ctx.config),
    unlocked,
    preview: preview ? { totalChars: preview.totalChars, previewChars: preview.previewChars } : null,
    saved: actor.kind === "user" ? isSaved(ctx.db, actor.user.id, article.id) : false,
  };
}

/** SEO data for <head> and JSON-LD: metadata only (never the body), and only when published (AC-44.09). */
export function getPublishedMeta(ctx: Pick<ServiceContext, "db" | "now">, slug: string): SeoArticle | null {
  const row = ctx.db
    .select({ article: articles, categoryName: categories.name, authorName: users.displayName })
    .from(articles)
    .leftJoin(categories, eq(categories.id, articles.categoryId))
    .innerJoin(users, eq(users.id, articles.authorId))
    .where(and(eq(articles.slug, slug), eq(articles.status, "published")))
    .get();
  if (!row) return null;
  const { article } = row;
  return {
    slug: article.slug,
    title: article.title,
    sapo: article.sapo,
    categoryName: row.categoryName,
    coverUrl: article.coverImageUrl,
    coverAlt: article.coverImageAlt,
    authorName: row.authorName ?? "編集部",
    publishedAt: article.originalPublishedAt ?? article.publishedAt ?? article.createdAt,
    modifiedAt: article.updatedAt,
    unlocked: windowsInEffect(ctx.db, [article.id], ctx.now).has(article.id),
  };
}

// ---------------------------------------------------------------------------
// Lists (US-42) — metadata only, no body reads
// ---------------------------------------------------------------------------

export type ArticleCard = {
  id: string;
  slug: string;
  title: string;
  sapo: string | null;
  categoryName: string | null;
  categorySlug: string | null;
  topic: string | null;
  image: string | null;
  imageAlt: string;
  publishedAt: Date;
  /** 会員限定 unless the unlock window is open (AC-42.04/05, AC-37.10). */
  badge: "members" | "unlocked";
};

const cardColumns = {
  id: articles.id,
  slug: articles.slug,
  title: articles.title,
  sapo: articles.sapo,
  categoryName: categories.name,
  categorySlug: categories.slug,
  topic: articles.topic,
  image: articles.coverImageUrl,
  imageAlt: articles.coverImageAlt,
  publishedAt: articles.originalPublishedAt,
};

function toCards(db: Pick<Db, "select">, rows: { [K in keyof typeof cardColumns]: unknown }[], now: Date): ArticleCard[] {
  const typed = rows as {
    id: string;
    slug: string;
    title: string;
    sapo: string | null;
    categoryName: string | null;
    categorySlug: string | null;
    topic: string | null;
    image: string | null;
    imageAlt: string | null;
    publishedAt: Date | null;
  }[];
  const open = windowsInEffect(db, typed.map((r) => r.id), now);
  return typed.map((r) => ({
    ...r,
    imageAlt: r.imageAlt ?? "",
    publishedAt: r.publishedAt ?? now,
    badge: open.has(r.id) ? "unlocked" : "members",
  }));
}

export type ListQuery = { categoryId?: string; topic?: string; page?: number; pageSize?: number; excludeIds?: string[] };

/** Published articles, newest original publish first (AC-42.02/03), paginated (AC-42.07). */
export function listPublished(ctx: Pick<ServiceContext, "db" | "now">, query: ListQuery = {}) {
  const conditions: SQL[] = [eq(articles.status, "published")];
  if (query.categoryId) conditions.push(eq(articles.categoryId, query.categoryId));
  if (query.topic) conditions.push(eq(articles.topic, query.topic));
  if (query.excludeIds?.length) conditions.push(sql`${articles.id} NOT IN ${query.excludeIds}`);
  const where = and(...conditions);
  const pageSize = query.pageSize ?? 10;
  const page = Math.max(1, Math.floor(query.page ?? 1));

  const rows = ctx.db
    .select(cardColumns)
    .from(articles)
    .leftJoin(categories, eq(categories.id, articles.categoryId))
    .where(where)
    .orderBy(desc(articles.originalPublishedAt), desc(articles.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize)
    .all();
  const [{ total }] = ctx.db.select({ total: count() }).from(articles).where(where).all();
  return { cards: toCards(ctx.db, rows, ctx.now), total, page, pageSize };
}

/** Sub-topics used by published articles of a category (AC-42.06). */
export function categoryTopics(ctx: Pick<ServiceContext, "db">, categoryId: string): string[] {
  return ctx.db
    .selectDistinct({ topic: articles.topic })
    .from(articles)
    .where(and(eq(articles.categoryId, categoryId), eq(articles.status, "published"), sql`${articles.topic} IS NOT NULL AND ${articles.topic} <> ''`))
    .orderBy(articles.topic)
    .all()
    .map((r) => r.topic as string);
}

/** A visible category by slug; hidden categories have no page (ASM-06). */
export function getCategoryBySlug(ctx: Pick<ServiceContext, "db">, slug: string) {
  return ctx.db.select().from(categories).where(and(eq(categories.slug, slug), eq(categories.hidden, false))).get() ?? null;
}

export function listCategoriesWithArticles(ctx: Pick<ServiceContext, "db">) {
  return ctx.db
    .select({ id: categories.id, slug: categories.slug, name: categories.name, total: count(articles.id) })
    .from(categories)
    .leftJoin(articles, and(eq(articles.categoryId, categories.id), eq(articles.status, "published")))
    .where(eq(categories.hidden, false))
    .groupBy(categories.id)
    .orderBy(categories.position, categories.name)
    .all();
}

// ---------------------------------------------------------------------------
// Saved articles (US-43)
// ---------------------------------------------------------------------------

function isSaved(db: Pick<Db, "select">, userId: string, articleId: string): boolean {
  return Boolean(db.select({ a: savedArticles.articleId }).from(savedArticles).where(and(eq(savedArticles.userId, userId), eq(savedArticles.articleId, articleId))).get());
}

function requireSignedIn(ctx: ServiceContext, actor: Actor, attemptedAction: string, articleId: string | null) {
  // PERM-04: anonymous → 401 (no session), the UI sends them to /login instead.
  // The refusal is audited like every other one (AC-14.07).
  if (actor.kind === "anonymous") {
    recordPermissionDenied(ctx.db, { actor: toAuditActor(actor), attemptedAction, target: { type: "article", id: articleId }, ip: ctx.ip, at: ctx.now });
    throw new AppError("unauthenticated", "記事を保存するにはログインしてください。");
  }
  return actor;
}

/** Every signed-in account may save (ASM-04, confirmed); only published articles. */
export function setSaved(ctx: ServiceContext, actor: Actor, articleId: string, saved: boolean): void {
  const user = requireSignedIn(ctx, actor, saved ? "article.save" : "article.unsave", articleId);
  const article = ctx.db.select({ id: articles.id, status: articles.status }).from(articles).where(eq(articles.id, articleId)).get();
  if (!article || article.status !== "published") throw new AppError("not_found", "記事が見つかりません。");
  if (saved) {
    ctx.db.insert(savedArticles).values({ userId: user.user.id, articleId, createdAt: ctx.now }).onConflictDoNothing().run();
  } else {
    ctx.db.delete(savedArticles).where(and(eq(savedArticles.userId, user.user.id), eq(savedArticles.articleId, articleId))).run();
  }
}

/** The caller's own saved articles that are still published (AC-43.03, AC-43.08). */
export function listSaved(ctx: ServiceContext, actor: Actor): ArticleCard[] {
  const user = requireSignedIn(ctx, actor, "article.saved_list", null);
  const rows = ctx.db
    .select(cardColumns)
    .from(savedArticles)
    .innerJoin(articles, eq(articles.id, savedArticles.articleId))
    .leftJoin(categories, eq(categories.id, articles.categoryId))
    .where(and(eq(savedArticles.userId, user.user.id), eq(articles.status, "published")))
    .orderBy(desc(savedArticles.createdAt))
    .all();
  return toCards(ctx.db, rows, ctx.now);
}

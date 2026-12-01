import "server-only";

import { createHash } from "node:crypto";

import { and, count, desc, eq, gt } from "drizzle-orm";

import type { Actor } from "@/server/auth/actor";
import type { AppConfig } from "@/server/config";
import type { Db } from "@/server/db/client";
import { articles, articleViews, categories, type Role } from "@/server/db/schema";

/**
 * Access ranking (US-45).
 *
 * Counting: at most one view per article per visitor per hour
 * (RANKING_VIEW_WINDOW_MINUTES, default 60). Hours are fixed buckets aligned
 * to the clock (agreed), so two opens in the same clock hour count once and
 * opens more than an hour apart always count twice. Editorial roles and known
 * bots are not counted. Visitors: the user id when signed in, otherwise a
 * hash of IP + user agent (no tracking cookie).
 *
 * Ranking: computed from the views table on each read, so it is always
 * current (well within the 10-minute refresh limit, AC-45.08), and only
 * published articles can appear — an unpublished or deleted article drops out
 * immediately (AC-45.09).
 */

const editorialRoles: readonly Role[] = ["system-admin", "admin", "reviewer", "reporter"];

/** Known crawlers, link previewers and monitors (AC-45.04). */
const BOT_RE =
  /bot\b|bot\/|crawler|spider|crawling|slurp|bingpreview|mediapartners|adsbot|facebookexternalhit|embedly|quora link preview|pinterest|vkshare|whatsapp|telegram|skypeuripreview|lighthouse|pagespeed|uptime|monitor|curl\/|wget\/|python-requests|httpclient|go-http-client/i;

export const isKnownBot = (userAgent: string | null | undefined) => !userAgent || BOT_RE.test(userAgent);

export type ViewInput = { articleId: string; actor: Actor; ip?: string | null; userAgent?: string | null };

/** Records a view if it counts. Returns true when a new view was stored. */
export function recordView(ctx: { db: Db; now: Date; config: AppConfig }, input: ViewInput): boolean {
  if (input.actor.kind === "user" && editorialRoles.includes(input.actor.user.role)) return false;
  if (isKnownBot(input.userAgent)) return false;

  const visitorKey =
    input.actor.kind === "user"
      ? `u:${input.actor.user.id}`
      : `a:${createHash("sha256").update(`${input.ip ?? ""}|${input.userAgent ?? ""}`).digest("base64url").slice(0, 22)}`;
  const windowMs = ctx.config.ranking.viewWindowMinutes * 60 * 1000;
  const hourBucket = Math.floor(ctx.now.getTime() / windowMs) * windowMs;

  const inserted = ctx.db
    .insert(articleViews)
    .values({ articleId: input.articleId, visitorKey, hourBucket, viewedAt: ctx.now })
    .onConflictDoNothing()
    .returning({ articleId: articleViews.articleId })
    .all();
  return inserted.length === 1;
}

export type RankingPeriod = "24h" | "week";
export type RankedArticle = { id: string; slug: string; title: string; categoryName: string | null; views: number };

const periodMs: Record<RankingPeriod, number> = { "24h": 24 * 60 * 60 * 1000, week: 7 * 24 * 60 * 60 * 1000 };

export function getRanking(
  ctx: { db: Db; now: Date; config: AppConfig },
  options: { period: RankingPeriod; categoryId?: string; limit?: number }
): RankedArticle[] {
  const since = new Date(ctx.now.getTime() - periodMs[options.period]);
  const conditions = [gt(articleViews.viewedAt, since), eq(articles.status, "published")];
  if (options.categoryId) conditions.push(eq(articles.categoryId, options.categoryId));
  const views = count(articleViews.articleId);

  return ctx.db
    .select({ id: articles.id, slug: articles.slug, title: articles.title, categoryName: categories.name, views })
    .from(articleViews)
    .innerJoin(articles, eq(articles.id, articleViews.articleId))
    .leftJoin(categories, eq(categories.id, articles.categoryId))
    .where(and(...conditions))
    .groupBy(articles.id)
    .orderBy(desc(views), desc(articles.originalPublishedAt))
    .limit(options.limit ?? ctx.config.ranking.topN)
    .all();
}

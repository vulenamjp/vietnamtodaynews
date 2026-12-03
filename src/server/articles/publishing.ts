import "server-only";

import { randomUUID } from "node:crypto";

import { and, asc, eq, isNull, lte, or, sql } from "drizzle-orm";

import { recordAudit, type AuditAction, type AuditActor } from "@/server/audit/audit-log";
import { requireRoles, toAuditActor, type Actor, type UserActor } from "@/server/auth/actor";
import { buildPreview } from "@/server/content/preview";
import { diffHtml } from "@/server/content/diff";
import { contentStoreOf, type ServiceContext } from "@/server/context";
import type { Db } from "@/server/db/client";
import {
  articleImages,
  articleRevisions,
  articles,
  categories,
  unlockWindows,
  users,
  type Article,
  type ArticleRevision,
  type Role,
  type UnlockWindow,
} from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { queueIndexing, removeFromIndex } from "@/server/search/index-events";
import { formatJst } from "@/lib/jst";

/**
 * Review & publishing (US-30 … US-37). Only reviewers, admins and system
 * admins act here (PERM-14/15/16); anyone else gets 403 + audit, including
 * the reporter who owns the article. Wrong lifecycle state → 409.
 *
 * Agreed behaviours:
 * - The queue is ordered by the latest submission time, oldest first (AC-30.03).
 * - Rejection and unpublish reasons are mandatory; whitespace is empty.
 * - A schedule must be strictly in the future (now is rejected, AC-36.02).
 * - `original_published_at` is set once at the first publish and never
 *   changes; republish and revision publish keep it (AC-33.11/12).
 * - A revision is only published while its article is `published`.
 * - Unlock windows: per article, always bounded; start defaults to the
 *   publish time, or the scheduled time for a scheduled article — in that
 *   case the whole window moves with the schedule (duration kept) until
 *   someone edits the start by hand (AC-37.05). In effect only while the
 *   article is published and start ≤ now < end.
 */

export const reviewerRoles = ["system-admin", "admin", "reviewer"] as const satisfies readonly Role[];

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const notFound = () => new AppError("not_found", "記事が見つかりません。");
const target = (article: Pick<Article, "id" | "slug">, note?: string) => ({ type: "article", id: article.id, label: note ? `${article.slug} (${note})` : article.slug });

function loadArticle(ctx: Pick<ServiceContext, "db">, id: string): Article {
  const article = ctx.db.select().from(articles).where(eq(articles.id, id)).get();
  if (!article || article.status === "deleted") throw notFound();
  return article;
}

function openRevision(ctx: Pick<ServiceContext, "db">, articleId: string): ArticleRevision | null {
  return ctx.db.select().from(articleRevisions).where(and(eq(articleRevisions.articleId, articleId), isNull(articleRevisions.closedAt))).get() ?? null;
}

function reviewer(ctx: ServiceContext, actor: Actor, attempted: string, article?: Pick<Article, "id" | "slug">): UserActor {
  return requireRoles(ctx, actor, reviewerRoles, attempted, article ? target(article) : { type: "article" });
}

function audit(tx: Parameters<typeof recordAudit>[0], ctx: Pick<ServiceContext, "ip" | "now">, actor: AuditActor, action: AuditAction, article: Pick<Article, "id" | "slug">, note?: string) {
  recordAudit(tx, { actor, action, target: target(article), result: "success", note, ip: ctx.ip, at: ctx.now });
}

function requireReason(reason: string | null | undefined, what: string): string {
  const value = reason?.trim() ?? "";
  if (!value) throw new AppError("validation", `${what}の理由を入力してください。`, "reason_required", { reason: `${what}の理由は必須です。` });
  return value.slice(0, 1000);
}

// ---------------------------------------------------------------------------
// US-30 review queue
// ---------------------------------------------------------------------------

export type QueueItem = {
  kind: "article" | "revision";
  articleId: string;
  revisionId: string | null;
  title: string;
  slug: string;
  categoryId: string | null;
  categoryName: string | null;
  authorId: string;
  authorLabel: string;
  submittedAt: Date | null;
  /** Created or edited through the editor API by an AI writing tool (US-74). */
  aiAssisted: boolean;
};

export function listReviewQueue(ctx: ServiceContext, actor: Actor, filter: { categoryId?: string; authorId?: string } = {}): QueueItem[] {
  reviewer(ctx, actor, "review.queue");
  const authorLabel = sql<string>`coalesce(${users.displayName}, ${users.deletedEmail}, ${users.email})`;

  const articleRows = ctx.db
    .select({
      articleId: articles.id,
      title: articles.title,
      slug: articles.slug,
      categoryId: articles.categoryId,
      categoryName: categories.name,
      authorId: articles.authorId,
      authorLabel,
      submittedAt: articles.submittedAt,
      aiAssisted: articles.aiAssisted,
    })
    .from(articles)
    .innerJoin(users, eq(users.id, articles.authorId))
    .leftJoin(categories, eq(categories.id, articles.categoryId))
    .where(eq(articles.status, "in_review"))
    .all()
    .map((r): QueueItem => ({ ...r, kind: "article", revisionId: null }));

  const revisionRows = ctx.db
    .select({
      articleId: articles.id,
      revisionId: articleRevisions.id,
      title: articleRevisions.title,
      slug: articles.slug,
      categoryId: articleRevisions.categoryId,
      categoryName: categories.name,
      authorId: articles.authorId,
      authorLabel,
      submittedAt: articleRevisions.submittedAt,
      aiAssisted: articles.aiAssisted,
    })
    .from(articleRevisions)
    .innerJoin(articles, eq(articles.id, articleRevisions.articleId))
    .innerJoin(users, eq(users.id, articles.authorId))
    .leftJoin(categories, eq(categories.id, articleRevisions.categoryId))
    .where(and(eq(articleRevisions.status, "rev_in_review"), isNull(articleRevisions.closedAt)))
    .all()
    .map((r): QueueItem => ({ ...r, kind: "revision" }));

  return [...articleRows, ...revisionRows]
    .filter((item) => (!filter.categoryId || item.categoryId === filter.categoryId) && (!filter.authorId || item.authorId === filter.authorId))
    .sort((a, b) => (a.submittedAt?.getTime() ?? 0) - (b.submittedAt?.getTime() ?? 0));
}

export type PublishQueueItem = Omit<QueueItem, "submittedAt"> & {
  status: "approved" | "scheduled";
  approvedAt: Date | null;
  scheduledAt: Date | null;
};

/**
 * Approved articles and revisions not yet live, shown under the review queue
 * so reviewers can publish them without hunting for them. Unscheduled items
 * first (oldest approval first), then scheduled ones by publish time.
 */
export function listPublishQueue(ctx: ServiceContext, actor: Actor, filter: { categoryId?: string; authorId?: string } = {}): PublishQueueItem[] {
  reviewer(ctx, actor, "review.queue");
  const authorLabel = sql<string>`coalesce(${users.displayName}, ${users.deletedEmail}, ${users.email})`;

  const articleRows = ctx.db
    .select({
      articleId: articles.id,
      title: articles.title,
      slug: articles.slug,
      categoryId: articles.categoryId,
      categoryName: categories.name,
      authorId: articles.authorId,
      authorLabel,
      aiAssisted: articles.aiAssisted,
      rawStatus: articles.status,
      approvedAt: articles.approvedAt,
      scheduledAt: articles.scheduledAt,
    })
    .from(articles)
    .innerJoin(users, eq(users.id, articles.authorId))
    .leftJoin(categories, eq(categories.id, articles.categoryId))
    .where(or(eq(articles.status, "approved"), eq(articles.status, "scheduled")))
    .all()
    .map(({ rawStatus, ...r }): PublishQueueItem => ({ ...r, kind: "article", revisionId: null, status: rawStatus === "scheduled" ? "scheduled" : "approved" }));

  const revisionRows = ctx.db
    .select({
      articleId: articles.id,
      revisionId: articleRevisions.id,
      title: articleRevisions.title,
      slug: articles.slug,
      categoryId: articleRevisions.categoryId,
      categoryName: categories.name,
      authorId: articles.authorId,
      authorLabel,
      aiAssisted: articles.aiAssisted,
      rawStatus: articleRevisions.status,
      approvedAt: articleRevisions.approvedAt,
      scheduledAt: articleRevisions.scheduledAt,
    })
    .from(articleRevisions)
    .innerJoin(articles, eq(articles.id, articleRevisions.articleId))
    .innerJoin(users, eq(users.id, articles.authorId))
    .leftJoin(categories, eq(categories.id, articleRevisions.categoryId))
    .where(and(or(eq(articleRevisions.status, "rev_approved"), eq(articleRevisions.status, "rev_scheduled")), isNull(articleRevisions.closedAt)))
    .all()
    .map(({ rawStatus, ...r }): PublishQueueItem => ({ ...r, kind: "revision", status: rawStatus === "rev_scheduled" ? "scheduled" : "approved" }));

  const key = (item: PublishQueueItem) => [item.status === "scheduled" ? 1 : 0, (item.status === "scheduled" ? item.scheduledAt : item.approvedAt)?.getTime() ?? 0];
  return [...articleRows, ...revisionRows]
    .filter((item) => (!filter.categoryId || item.categoryId === filter.categoryId) && (!filter.authorId || item.authorId === filter.authorId))
    .sort((a, b) => {
      const [ga, ta] = key(a);
      const [gb, tb] = key(b);
      return ga - gb || ta - tb;
    });
}

// ---------------------------------------------------------------------------
// US-32 approve / reject
// ---------------------------------------------------------------------------

export function approveArticle(ctx: ServiceContext, actor: Actor, id: string): void {
  const article = loadArticle(ctx, id);
  const who = reviewer(ctx, actor, "article.approve", article);
  ctx.db.transaction((tx) => {
    const moved = tx
      .update(articles)
      .set({ status: "approved", approvedBy: who.user.id, approvedAt: ctx.now, lastRejectionReason: null, updatedAt: ctx.now })
      .where(and(eq(articles.id, id), eq(articles.status, "in_review")))
      .returning({ id: articles.id })
      .all();
    if (moved.length !== 1) throw new AppError("conflict", "審査中の記事のみ承認できます。", "not_in_review");
    audit(tx, ctx, toAuditActor(who), "article.approve", article);
  });
}

export function rejectArticle(ctx: ServiceContext, actor: Actor, id: string, rawReason: string): void {
  const article = loadArticle(ctx, id);
  const who = reviewer(ctx, actor, "article.reject", article);
  const reason = requireReason(rawReason, "差し戻し");
  ctx.db.transaction((tx) => {
    const moved = tx
      .update(articles)
      .set({ status: "draft", lastRejectionReason: reason, approvedBy: null, approvedAt: null, updatedAt: ctx.now })
      .where(and(eq(articles.id, id), eq(articles.status, "in_review")))
      .returning({ id: articles.id })
      .all();
    if (moved.length !== 1) throw new AppError("conflict", "審査中の記事のみ差し戻せます。", "not_in_review");
    audit(tx, ctx, toAuditActor(who), "article.reject", article, reason);
  });
}

function loadRevisionFor(ctx: ServiceContext, articleId: string): { article: Article; revision: ArticleRevision } {
  const article = loadArticle(ctx, articleId);
  const revision = openRevision(ctx, articleId);
  if (!revision) throw new AppError("not_found", "修正版が見つかりません。");
  return { article, revision };
}

export function approveRevision(ctx: ServiceContext, actor: Actor, articleId: string): void {
  const article = loadArticle(ctx, articleId);
  const who = reviewer(ctx, actor, "article.approve", article);
  const { revision } = loadRevisionFor(ctx, articleId);
  ctx.db.transaction((tx) => {
    const moved = tx
      .update(articleRevisions)
      .set({ status: "rev_approved", approvedBy: who.user.id, approvedAt: ctx.now, lastRejectionReason: null, updatedAt: ctx.now })
      .where(and(eq(articleRevisions.id, revision.id), eq(articleRevisions.status, "rev_in_review")))
      .returning({ id: articleRevisions.id })
      .all();
    if (moved.length !== 1) throw new AppError("conflict", "審査中の修正版のみ承認できます。", "not_in_review");
    audit(tx, ctx, toAuditActor(who), "article.approve", article, `revision ${revision.id}`);
  });
}

export function rejectRevision(ctx: ServiceContext, actor: Actor, articleId: string, rawReason: string): void {
  const article = loadArticle(ctx, articleId);
  const who = reviewer(ctx, actor, "article.reject", article);
  const reason = requireReason(rawReason, "差し戻し");
  const { revision } = loadRevisionFor(ctx, articleId);
  ctx.db.transaction((tx) => {
    const moved = tx
      .update(articleRevisions)
      .set({ status: "rev_draft", lastRejectionReason: reason, approvedBy: null, approvedAt: null, updatedAt: ctx.now })
      .where(and(eq(articleRevisions.id, revision.id), eq(articleRevisions.status, "rev_in_review")))
      .returning({ id: articleRevisions.id })
      .all();
    if (moved.length !== 1) throw new AppError("conflict", "審査中の修正版のみ差し戻せます。", "not_in_review");
    audit(tx, ctx, toAuditActor(who), "article.reject", article, `revision ${revision.id}: ${reason}`);
  });
}

// ---------------------------------------------------------------------------
// US-33 publish / US-34 unpublish
// ---------------------------------------------------------------------------

/** Makes the article visible. Caller has checked permission; `from` guards against races. */
function applyPublish(tx: Tx, ctx: Pick<ServiceContext, "now" | "ip">, article: Article, publisherId: string, auditActor: AuditActor, from: Article["status"][], note?: string): boolean {
  const moved = tx
    .update(articles)
    .set({
      status: "published",
      publishedAt: ctx.now,
      publishedBy: publisherId,
      // Set once, never changed again (AC-33.11/12).
      originalPublishedAt: article.originalPublishedAt ?? ctx.now,
      slugLocked: true,
      scheduledAt: null,
      scheduledBy: null,
      lastUnpublishReason: null,
      updatedAt: ctx.now,
    })
    .where(and(eq(articles.id, article.id), or(...from.map((s) => eq(articles.status, s)))))
    .returning({ id: articles.id })
    .all();
  if (moved.length !== 1) return false;
  queueIndexing(tx, article.id, ctx.now);
  audit(tx, ctx, auditActor, "article.publish", article, note);
  return true;
}

export function publishArticle(ctx: ServiceContext, actor: Actor, id: string): void {
  const article = loadArticle(ctx, id);
  const who = reviewer(ctx, actor, "article.publish", article);
  if (article.status !== "approved" && article.status !== "unpublished") {
    throw new AppError(
      "conflict",
      article.status === "scheduled" ? "公開予約中の記事は、予約を取り消してから公開してください。" : "承認済みまたは非公開の記事のみ公開できます。",
      "not_publishable"
    );
  }
  ctx.db.transaction((tx) => {
    const note = article.status === "unpublished" ? "republish" : undefined;
    if (!applyPublish(tx, ctx, article, who.user.id, toAuditActor(who), ["approved", "unpublished"], note)) {
      throw new AppError("conflict", "記事の状態が変わりました。画面を更新してください。", "not_publishable");
    }
  });
}

/** Replaces the live content and metadata with the revision, keeping URL and original publish time (AC-33.10/11). */
function applyRevision(tx: Tx, ctx: Pick<ServiceContext, "now" | "ip">, article: Article, revision: ArticleRevision, auditActor: AuditActor, from: ArticleRevision["status"]): boolean {
  const closed = tx
    .update(articleRevisions)
    .set({ closedAt: ctx.now, closeReason: "published", updatedAt: ctx.now })
    .where(and(eq(articleRevisions.id, revision.id), eq(articleRevisions.status, from), isNull(articleRevisions.closedAt)))
    .returning({ id: articleRevisions.id })
    .all();
  if (closed.length !== 1) return false;

  tx.update(articles)
    .set({
      title: revision.title,
      categoryId: revision.categoryId,
      topic: revision.topic,
      sapo: revision.sapo,
      coverImageUrl: revision.coverImageUrl,
      coverImageAlt: revision.coverImageAlt,
      coverImageCaption: revision.coverImageCaption,
      keywords: revision.keywords,
      readingTimeMinutes: revision.readingTimeMinutes,
      contentKey: revision.contentKey,
      lastEditorId: revision.lastEditorId,
      updatedAt: ctx.now,
    })
    .where(eq(articles.id, article.id))
    .run();
  // The revision's image references become the article's.
  tx.delete(articleImages).where(and(eq(articleImages.ownerType, "article"), eq(articleImages.ownerId, article.id))).run();
  tx.update(articleImages)
    .set({ ownerType: "article", ownerId: article.id })
    .where(and(eq(articleImages.ownerType, "revision"), eq(articleImages.ownerId, revision.id)))
    .run();
  queueIndexing(tx, article.id, ctx.now); // new content replaces the old index entry (AC-48.08)
  audit(tx, ctx, auditActor, "article.publish", article, `revision ${revision.id}`);
  return true;
}

export function publishRevision(ctx: ServiceContext, actor: Actor, articleId: string): void {
  const article = loadArticle(ctx, articleId);
  const who = reviewer(ctx, actor, "article.publish", article);
  const { revision } = loadRevisionFor(ctx, articleId);
  if (revision.status !== "rev_approved") throw new AppError("conflict", "承認済みの修正版のみ公開できます。", "not_publishable");
  if (article.status !== "published") throw new AppError("conflict", "記事が公開中のときのみ修正版を公開できます。", "article_not_published");
  ctx.db.transaction((tx) => {
    if (!applyRevision(tx, ctx, article, revision, toAuditActor(who), "rev_approved")) {
      throw new AppError("conflict", "修正版の状態が変わりました。画面を更新してください。", "not_publishable");
    }
  });
}

export function unpublishArticle(ctx: ServiceContext, actor: Actor, id: string, rawReason: string): void {
  const article = loadArticle(ctx, id);
  const who = reviewer(ctx, actor, "article.unpublish", article);
  const reason = requireReason(rawReason, "非公開");
  ctx.db.transaction((tx) => {
    // The open revision and the unlock window are deliberately left alone (TRANS-30, DEC-21).
    const moved = tx
      .update(articles)
      .set({ status: "unpublished", lastUnpublishReason: reason, updatedAt: ctx.now })
      .where(and(eq(articles.id, id), eq(articles.status, "published")))
      .returning({ id: articles.id })
      .all();
    if (moved.length !== 1) throw new AppError("conflict", "公開中の記事のみ非公開にできます。", "not_published");
    removeFromIndex(tx, id);
    audit(tx, ctx, toAuditActor(who), "article.unpublish", article, reason);
  });
}

// ---------------------------------------------------------------------------
// US-36 scheduling
// ---------------------------------------------------------------------------

function requireFuture(ctx: ServiceContext, at: Date | null): Date {
  if (!at || Number.isNaN(at.getTime())) {
    throw new AppError("validation", "公開日時を入力してください。", "invalid_time", { publishAt: "日時を入力してください（日本時間）。" });
  }
  if (at.getTime() <= ctx.now.getTime()) {
    throw new AppError("validation", "公開日時は現在より後の時刻を指定してください。", "time_in_past", { publishAt: "現在より後の日時を指定してください（日本時間）。" });
  }
  return at;
}

/** Moves unlock windows that follow the schedule, keeping their duration (AC-37.05). */
function shiftFollowingWindows(tx: Tx, articleId: string, from: Date | null, to: Date, by: string, now: Date) {
  if (!from) return;
  const delta = to.getTime() - from.getTime();
  const windows = tx.select().from(unlockWindows).where(and(eq(unlockWindows.articleId, articleId), isNull(unlockWindows.cancelledAt), eq(unlockWindows.followsSchedule, true))).all();
  for (const w of windows) {
    tx.update(unlockWindows)
      .set({ startsAt: new Date(w.startsAt.getTime() + delta), endsAt: new Date(w.endsAt.getTime() + delta), updatedAt: now, updatedBy: by })
      .where(eq(unlockWindows.id, w.id))
      .run();
  }
}

/** Schedules an approved article, or moves the time of a scheduled one (AC-36.01/07). */
export function scheduleArticle(ctx: ServiceContext, actor: Actor, id: string, publishAt: Date | null): void {
  const article = loadArticle(ctx, id);
  const who = reviewer(ctx, actor, "article.schedule", article);
  const at = requireFuture(ctx, publishAt);
  if (article.status !== "approved" && article.status !== "scheduled") {
    throw new AppError("conflict", "承認済みの記事のみ公開予約できます。", "not_schedulable");
  }
  ctx.db.transaction((tx) => {
    const moved = tx
      .update(articles)
      .set({ status: "scheduled", scheduledAt: at, scheduledBy: who.user.id, updatedAt: ctx.now })
      .where(and(eq(articles.id, id), or(eq(articles.status, "approved"), eq(articles.status, "scheduled"))))
      .returning({ id: articles.id })
      .all();
    if (moved.length !== 1) throw new AppError("conflict", "記事の状態が変わりました。画面を更新してください。", "not_schedulable");
    shiftFollowingWindows(tx, id, article.scheduledAt, at, who.user.id, ctx.now);
    const note = article.status === "scheduled" ? `${formatJst(article.scheduledAt)} → ${formatJst(at)} JST` : `${formatJst(at)} JST`;
    audit(tx, ctx, toAuditActor(who), "article.schedule", article, note);
  });
}

export function cancelSchedule(ctx: ServiceContext, actor: Actor, id: string): void {
  const article = loadArticle(ctx, id);
  const who = reviewer(ctx, actor, "article.cancel_schedule", article);
  ctx.db.transaction((tx) => {
    const moved = tx
      .update(articles)
      .set({ status: "approved", scheduledAt: null, scheduledBy: null, updatedAt: ctx.now })
      .where(and(eq(articles.id, id), eq(articles.status, "scheduled")))
      .returning({ id: articles.id })
      .all();
    if (moved.length !== 1) throw new AppError("conflict", "公開予約中の記事ではありません。", "not_scheduled");
    audit(tx, ctx, toAuditActor(who), "article.cancel_schedule", article, `${formatJst(article.scheduledAt)} JST`);
  });
}

export function scheduleRevision(ctx: ServiceContext, actor: Actor, articleId: string, publishAt: Date | null): void {
  const article = loadArticle(ctx, articleId);
  const who = reviewer(ctx, actor, "article.schedule", article);
  const at = requireFuture(ctx, publishAt);
  const { revision } = loadRevisionFor(ctx, articleId);
  if (revision.status !== "rev_approved" && revision.status !== "rev_scheduled") {
    throw new AppError("conflict", "承認済みの修正版のみ公開予約できます。", "not_schedulable");
  }
  ctx.db.transaction((tx) => {
    tx.update(articleRevisions)
      .set({ status: "rev_scheduled", scheduledAt: at, scheduledBy: who.user.id, updatedAt: ctx.now })
      .where(eq(articleRevisions.id, revision.id))
      .run();
    const note = revision.status === "rev_scheduled" ? `${formatJst(revision.scheduledAt)} → ${formatJst(at)} JST` : `${formatJst(at)} JST`;
    audit(tx, ctx, toAuditActor(who), "article.schedule", article, `revision ${revision.id}: ${note}`);
  });
}

export function cancelRevisionSchedule(ctx: ServiceContext, actor: Actor, articleId: string): void {
  const article = loadArticle(ctx, articleId);
  const who = reviewer(ctx, actor, "article.cancel_schedule", article);
  const { revision } = loadRevisionFor(ctx, articleId);
  ctx.db.transaction((tx) => {
    const moved = tx
      .update(articleRevisions)
      .set({ status: "rev_approved", scheduledAt: null, scheduledBy: null, updatedAt: ctx.now })
      .where(and(eq(articleRevisions.id, revision.id), eq(articleRevisions.status, "rev_scheduled")))
      .returning({ id: articleRevisions.id })
      .all();
    if (moved.length !== 1) throw new AppError("conflict", "公開予約中の修正版ではありません。", "not_scheduled");
    audit(tx, ctx, toAuditActor(who), "article.cancel_schedule", article, `revision ${revision.id}`);
  });
}

function schedulerActor(db: Pick<Db, "select">, userId: string | null): AuditActor {
  if (!userId) return { kind: "system", job: "scheduled-publish" };
  const user = db.select({ email: users.email, deletedEmail: users.deletedEmail }).from(users).where(eq(users.id, userId)).get();
  return { kind: "user", id: userId, label: user?.deletedEmail ?? user?.email ?? userId };
}

/**
 * Scheduled publishing job (TRANS-08/28). Idempotent: each publish is a
 * conditional update on (status, scheduled_at), so a rerun or a parallel run
 * cannot publish twice (AC-36.11). Publisher = whoever set the schedule, even
 * if that account is now locked or deleted (AC-36.06, ASM-02).
 */
export function runScheduledPublishing(ctx: { db: Db; now: Date }): number {
  let published = 0;
  const due = ctx.db
    .select()
    .from(articles)
    .where(and(eq(articles.status, "scheduled"), lte(articles.scheduledAt, ctx.now)))
    .all();
  for (const article of due) {
    ctx.db.transaction((tx) => {
      const ok = tx
        .update(articles)
        .set({ status: "approved" })
        .where(and(eq(articles.id, article.id), eq(articles.status, "scheduled"), eq(articles.scheduledAt, article.scheduledAt!)))
        .returning({ id: articles.id })
        .all();
      if (ok.length !== 1) return;
      const fresh = { ...article, status: "approved" as const };
      if (applyPublish(tx, { now: ctx.now }, fresh, article.scheduledBy ?? article.approvedBy ?? article.authorId, schedulerActor(tx, article.scheduledBy), ["approved"], `scheduled ${formatJst(article.scheduledAt)} JST`)) {
        published++;
      }
    });
  }

  const dueRevisions = ctx.db
    .select({ revision: articleRevisions, article: articles })
    .from(articleRevisions)
    .innerJoin(articles, eq(articles.id, articleRevisions.articleId))
    .where(and(eq(articleRevisions.status, "rev_scheduled"), isNull(articleRevisions.closedAt), lte(articleRevisions.scheduledAt, ctx.now)))
    .all();
  for (const { revision, article } of dueRevisions) {
    // A revision only replaces a live article; otherwise it waits (still scheduled) until republished.
    if (article.status !== "published") continue;
    ctx.db.transaction((tx) => {
      if (applyRevision(tx, { now: ctx.now }, article, revision, schedulerActor(tx, revision.scheduledBy), "rev_scheduled")) published++;
    });
  }
  return published;
}

// ---------------------------------------------------------------------------
// US-37 unlock windows
// ---------------------------------------------------------------------------

export function activeUnlockWindow(db: Pick<Db, "select">, articleId: string): UnlockWindow | null {
  return db.select().from(unlockWindows).where(and(eq(unlockWindows.articleId, articleId), isNull(unlockWindows.cancelledAt))).get() ?? null;
}

/** Free reading applies only while published and start ≤ now < end (AC-37.11/12, AC-34.10, AC-37.17). */
export function isUnlockedNow(article: Pick<Article, "status">, window: Pick<UnlockWindow, "startsAt" | "endsAt" | "cancelledAt"> | null, now: Date): boolean {
  return Boolean(window && !window.cancelledAt && article.status === "published" && window.startsAt <= now && now < window.endsAt);
}

export type UnlockInput = {
  /** Start; omit to use the publish time (or the scheduled time). */
  startsAt?: Date | null;
  /** "12h" / "24h" quick options, or a custom end. */
  duration?: "12h" | "24h";
  endsAt?: Date | null;
};

function defaultStart(article: Article): { start: Date; follows: boolean } | null {
  if (article.status === "scheduled" && article.scheduledAt) return { start: article.scheduledAt, follows: true };
  if (article.status === "published" && article.publishedAt) return { start: article.publishedAt, follows: false };
  return null;
}

function resolveWindow(article: Article, input: UnlockInput, current?: UnlockWindow) {
  const fallback = current ? { start: current.startsAt, follows: current.followsSchedule } : defaultStart(article);
  const start = input.startsAt ?? fallback?.start ?? null;
  if (!start) throw new AppError("validation", "開始日時を入力してください。", "invalid_window", { startsAt: "開始日時を入力してください（日本時間）。" });
  const follows = input.startsAt ? input.startsAt.getTime() === fallback?.start.getTime() && Boolean(fallback?.follows) : Boolean(fallback?.follows);
  const hours = input.duration === "12h" ? 12 : input.duration === "24h" ? 24 : null;
  const end = hours ? new Date(start.getTime() + hours * 60 * 60 * 1000) : (input.endsAt ?? null);
  // DEC-12: no unbounded unlock.
  if (!end) throw new AppError("validation", "終了日時を入力してください。無期限の無料公開はできません。", "invalid_window", { endsAt: "終了日時を入力してください（日本時間）。" });
  if (end.getTime() <= start.getTime()) {
    throw new AppError("validation", "終了日時は開始日時より後にしてください。", "invalid_window", { endsAt: "開始日時より後の日時を指定してください。" });
  }
  return { start, end, follows };
}

const windowNote = (start: Date, end: Date) => `${formatJst(start)} → ${formatJst(end)} JST`;

export function setUnlockWindow(ctx: ServiceContext, actor: Actor, articleId: string, input: UnlockInput): UnlockWindow {
  const article = loadArticle(ctx, articleId);
  const who = reviewer(ctx, actor, "article.unlock_window.set", article);
  if (article.status !== "published" && article.status !== "scheduled") {
    throw new AppError("conflict", "公開中または公開予約中の記事のみ無料公開を設定できます。", "not_unlockable");
  }
  if (activeUnlockWindow(ctx.db, articleId)) throw new AppError("conflict", "この記事にはすでに無料公開期間が設定されています。編集してください。", "window_exists");
  const { start, end, follows } = resolveWindow(article, input);
  const id = randomUUID();
  ctx.db.transaction((tx) => {
    tx.insert(unlockWindows).values({ id, articleId, startsAt: start, endsAt: end, followsSchedule: follows, createdBy: who.user.id, createdAt: ctx.now }).run();
    audit(tx, ctx, toAuditActor(who), "article.unlock_window.set", article, windowNote(start, end));
  });
  return activeUnlockWindow(ctx.db, articleId)!;
}

export function updateUnlockWindow(ctx: ServiceContext, actor: Actor, articleId: string, input: UnlockInput): UnlockWindow {
  const article = loadArticle(ctx, articleId);
  const who = reviewer(ctx, actor, "article.unlock_window.update", article);
  const current = activeUnlockWindow(ctx.db, articleId);
  if (!current) throw new AppError("not_found", "無料公開期間が設定されていません。");
  const { start, end, follows } = resolveWindow(article, input, current);
  ctx.db.transaction((tx) => {
    tx.update(unlockWindows)
      .set({ startsAt: start, endsAt: end, followsSchedule: follows, updatedAt: ctx.now, updatedBy: who.user.id })
      .where(eq(unlockWindows.id, current.id))
      .run();
    audit(tx, ctx, toAuditActor(who), "article.unlock_window.update", article, `${windowNote(current.startsAt, current.endsAt)} ⇒ ${windowNote(start, end)}`);
  });
  return activeUnlockWindow(ctx.db, articleId)!;
}

export function cancelUnlockWindow(ctx: ServiceContext, actor: Actor, articleId: string): void {
  const article = loadArticle(ctx, articleId);
  const who = reviewer(ctx, actor, "article.unlock_window.cancel", article);
  const current = activeUnlockWindow(ctx.db, articleId);
  if (!current) throw new AppError("not_found", "無料公開期間が設定されていません。");
  ctx.db.transaction((tx) => {
    tx.update(unlockWindows).set({ cancelledAt: ctx.now, cancelledBy: who.user.id }).where(eq(unlockWindows.id, current.id)).run();
    audit(tx, ctx, toAuditActor(who), "article.unlock_window.cancel", article, windowNote(current.startsAt, current.endsAt));
  });
}

// ---------------------------------------------------------------------------
// US-31 editorial preview & the review page
// ---------------------------------------------------------------------------

export async function getReviewView(ctx: ServiceContext, actor: Actor, articleId: string) {
  const article = ctx.db.select().from(articles).where(eq(articles.id, articleId)).get();
  // Reporters (even the owner), members and anonymous are refused (AC-31.07).
  reviewer(ctx, actor, "review.view", article ?? { id: articleId, slug: articleId });
  if (!article || article.status === "deleted") throw notFound();

  const store = contentStoreOf(ctx);
  const body = article.contentKey ? await store.get(article.contentKey) : "";
  const revision = openRevision(ctx, articleId);
  const revisionBody = revision?.contentKey ? await store.get(revision.contentKey) : revision ? "" : null;
  const category = article.categoryId ? ctx.db.select().from(categories).where(eq(categories.id, article.categoryId)).get() : null;
  const author = ctx.db.select({ displayName: users.displayName, email: users.email, deletedEmail: users.deletedEmail }).from(users).where(eq(users.id, article.authorId)).get();
  const window = activeUnlockWindow(ctx.db, articleId);

  return {
    article,
    body,
    revision,
    revisionBody,
    categoryName: category?.name ?? null,
    authorLabel: author?.displayName ?? author?.deletedEmail ?? author?.email ?? "—",
    unlockWindow: window,
    unlockedNow: isUnlockedNow(article, window, ctx.now),
    preview: (html: string) => buildPreview(html, ctx.config.preview),
    diff: revision && revisionBody !== null ? diffHtml(body, revisionBody) : null,
  };
}

/** Category options and author options for the queue filters. */
export function queueFilterOptions(ctx: ServiceContext) {
  return {
    categories: ctx.db.select({ id: categories.id, name: categories.name }).from(categories).orderBy(asc(categories.id)).all(),
    authors: ctx.db
      .select({ id: users.id, label: sql<string>`coalesce(${users.displayName}, ${users.email})` })
      .from(users)
      .where(and(isNull(users.deletedAt), or(eq(users.role, "reporter"), eq(users.role, "admin"), eq(users.role, "system-admin"))))
      .orderBy(asc(users.email))
      .all(),
  };
}

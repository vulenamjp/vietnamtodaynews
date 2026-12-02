import "server-only";

import { randomUUID } from "node:crypto";

import { and, asc, count, eq, gt, inArray, min, sql } from "drizzle-orm";

import { recordAudit, type AuditAction } from "@/server/audit/audit-log";
import { deny, requireRoles, requireUser, toAuditActor, type Actor, type UserActor } from "@/server/auth/actor";
import type { ServiceContext } from "@/server/context";
import { articles, commentReports, comments, users, type Role } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { freeForMembers, readingRight, windowsInEffect } from "@/server/reading/reading";

/**
 * Comments (US-65) and their moderation (US-66).
 *
 * Agreed behaviours:
 * - Posting: members with a plan in effect and editorial roles (PERM-26,
 *   ASM-09). An expired plan cannot post, even on an article it can read.
 * - Reading comments needs full reading rights to the article, because
 *   comments may quote locked content (ASM-09). Others get the count only.
 * - Plain text, shown escaped; URLs are not turned into links (AC-65.04).
 * - Everything follows the article: not published → 404 (AC-65.08).
 * - Moderators: system-admin, admin, reviewer (PERM-27). A hidden comment
 *   stays for moderators; "restore" also clears its reports (= "no problem").
 */

export const moderatorRoles = ["system-admin", "admin", "reviewer"] as const satisfies readonly Role[];
const editorialRoles: readonly Role[] = ["system-admin", "admin", "reviewer", "reporter"];

export type CommentView = {
  id: string;
  body: string;
  authorName: string;
  createdAt: Date;
  mine: boolean;
  hidden: boolean;
  hiddenReason: string | null;
  reportCount: number;
  reportedByMe: boolean;
};

export type CommentsSection = {
  articleId: string;
  count: number;
  /** Full rights: comment texts are included. Otherwise only the count. */
  visible: boolean;
  comments: CommentView[];
  closed: boolean;
  canPost: boolean;
  /** Why the viewer cannot post, for the UI. */
  postBlockedReason: "anonymous" | "unverified" | "no_plan" | "closed" | null;
  isModerator: boolean;
  /** ACCESS_MODE=members: posting is open to every verified member, so the UI invites sign-up, not a plan. */
  freeForMembers: boolean;
};

const notFound = () => new AppError("not_found", "記事が見つかりません。");

function publishedArticle(ctx: ServiceContext, articleId: string) {
  const article = ctx.db.select().from(articles).where(and(eq(articles.id, articleId), eq(articles.status, "published"))).get();
  if (!article) throw notFound();
  return article;
}

const isModerator = (actor: Actor) => actor.kind === "user" && (moderatorRoles as readonly Role[]).includes(actor.user.role);

/** PERM-26: an editorial role, or a member whose plan is in effect today (any verified member in the free-for-members mode). */
function mayPost(ctx: ServiceContext, actor: Actor, article: typeof articles.$inferSelect): boolean {
  if (actor.kind !== "user") return false;
  if (editorialRoles.includes(actor.user.role)) return true;
  const { reason } = readingRight(ctx, actor, article, false);
  return reason === "premium" || reason === "member";
}

function fullRights(ctx: ServiceContext, actor: Actor, article: typeof articles.$inferSelect): boolean {
  return readingRight(ctx, actor, article, windowsInEffect(ctx.db, [article.id], ctx.now).has(article.id)).full;
}

const displayName = (u: { displayName: string | null; deletedAt: Date | null; role: Role }) =>
  u.deletedAt ? "退会したユーザー" : u.displayName?.trim() || (u.role === "member" ? "読者" : "編集部");

/** The comment block of an article page. */
export function getCommentsSection(ctx: ServiceContext, actor: Actor, articleId: string): CommentsSection {
  const article = publishedArticle(ctx, articleId);
  const moderator = isModerator(actor);
  const visible = fullRights(ctx, actor, article);
  const [{ n }] = ctx.db.select({ n: count() }).from(comments).where(and(eq(comments.articleId, article.id), sql`${comments.hiddenAt} IS NULL`)).all();

  let list: CommentView[] = [];
  if (visible) {
    const rows = ctx.db
      .select({ comment: comments, author: { displayName: users.displayName, deletedAt: users.deletedAt, role: users.role } })
      .from(comments)
      .innerJoin(users, eq(users.id, comments.userId))
      .where(and(eq(comments.articleId, article.id), moderator ? undefined : sql`${comments.hiddenAt} IS NULL`))
      .orderBy(asc(comments.createdAt), sql`${comments}.rowid`)
      .all();
    const ids = rows.map((r) => r.comment.id);
    const reports = ids.length
      ? ctx.db.select({ commentId: commentReports.commentId, userId: commentReports.userId }).from(commentReports).where(inArray(commentReports.commentId, ids)).all()
      : [];
    const me = actor.kind === "user" ? actor.user.id : null;
    list = rows.map(({ comment, author }) => ({
      id: comment.id,
      body: comment.body,
      authorName: displayName(author),
      createdAt: comment.createdAt,
      mine: comment.userId === me,
      hidden: Boolean(comment.hiddenAt),
      hiddenReason: moderator ? comment.hiddenReason : null,
      reportCount: moderator ? reports.filter((r) => r.commentId === comment.id).length : 0,
      reportedByMe: reports.some((r) => r.commentId === comment.id && r.userId === me),
    }));
  }

  const canPost = mayPost(ctx, actor, article) && !article.commentsClosed;
  const free = freeForMembers(ctx.config);
  const postBlockedReason = canPost
    ? null
    : actor.kind === "anonymous"
      ? "anonymous"
      : article.commentsClosed
        ? "closed"
        : free
          ? "unverified"
          : "no_plan";
  return { articleId: article.id, count: n, visible, comments: list, closed: article.commentsClosed, canPost, postBlockedReason, isModerator: moderator, freeForMembers: free };
}

export function postComment(ctx: ServiceContext, actor: Actor, articleId: string, rawBody: string): CommentView {
  const self = requireUser(ctx, actor, "comment.post", { type: "article", id: articleId });
  const article = publishedArticle(ctx, articleId);
  if (!mayPost(ctx, actor, article)) deny(ctx, actor, "comment.post", { type: "article", id: article.id, label: article.slug }, "コメントを投稿できるのは、電子版をご契約中の会員です。");
  if (article.commentsClosed) throw new AppError("conflict", "この記事のコメント受付は終了しました。", "comments_closed");

  const body = (rawBody ?? "").replace(/\r\n?/g, "\n").trim();
  const { maxChars, rateLimit, rateWindowMinutes } = ctx.config.comments;
  const length = [...body].length;
  if (length === 0 || length > maxChars) {
    throw new AppError("validation", "入力内容を確認してください。", "invalid_comment", { body: `コメントは1〜${maxChars}文字で入力してください。` });
  }
  // AC-65.05: at most N comments per window, counted from what was actually posted.
  const since = new Date(ctx.now.getTime() - rateWindowMinutes * 60 * 1000);
  const [{ recent }] = ctx.db.select({ recent: count() }).from(comments).where(and(eq(comments.userId, self.user.id), gt(comments.createdAt, since))).all();
  if (recent >= rateLimit) throw new AppError("rate_limited", `短時間に多くのコメントが投稿されました。${rateWindowMinutes}分ほど時間をおいてから、もう一度お試しください。`, "comment_rate_limited");

  const id = randomUUID();
  ctx.db.insert(comments).values({ id, articleId: article.id, userId: self.user.id, body, createdAt: ctx.now }).run();
  return { id, body, authorName: displayName(self.user), createdAt: ctx.now, mine: true, hidden: false, hiddenReason: null, reportCount: 0, reportedByMe: false };
}

function loadComment(ctx: ServiceContext, commentId: string) {
  const row = ctx.db
    .select({ comment: comments, article: articles })
    .from(comments)
    .innerJoin(articles, eq(articles.id, comments.articleId))
    .where(eq(comments.id, commentId))
    .get();
  if (!row) throw new AppError("not_found", "コメントが見つかりません。");
  return row;
}

const commentTarget = (c: { id: string; body: string }) => ({ type: "comment", id: c.id, label: [...c.body].slice(0, 40).join("") });

/** AC-65.06: authors delete their own comment; nobody else's. */
export function deleteOwnComment(ctx: ServiceContext, actor: Actor, commentId: string): void {
  const self = requireUser(ctx, actor, "comment.delete_own", { type: "comment", id: commentId });
  const { comment } = loadComment(ctx, commentId);
  if (comment.userId !== self.user.id) deny(ctx, actor, "comment.delete_own", commentTarget(comment));
  ctx.db.transaction((tx) => {
    tx.delete(comments).where(eq(comments.id, comment.id)).run();
    recordAudit(tx, { actor: toAuditActor(self), action: "comment.delete_own", target: commentTarget(comment), result: "success", ip: ctx.ip, at: ctx.now });
  });
}

/** AC-65.07: one report per reader per comment; a duplicate is ignored. */
export function reportComment(ctx: ServiceContext, actor: Actor, commentId: string, rawReason: string): { duplicate: boolean } {
  const self = requireUser(ctx, actor, "comment.report", { type: "comment", id: commentId });
  const { comment, article } = loadComment(ctx, commentId);
  // Only readers who can see the comment can report it.
  if (article.status !== "published" || comment.hiddenAt || !fullRights(ctx, actor, article)) throw new AppError("not_found", "コメントが見つかりません。");
  const reason = (rawReason ?? "").trim().slice(0, 200);
  if (!reason) throw new AppError("validation", "入力内容を確認してください。", "invalid_report", { reason: "通報の理由を選択してください。" });
  const inserted = ctx.db.insert(commentReports).values({ commentId: comment.id, userId: self.user.id, reason, createdAt: ctx.now }).onConflictDoNothing().run().changes;
  return { duplicate: inserted === 0 };
}

// ---------------------------------------------------------------------------
// Moderation (US-66)
// ---------------------------------------------------------------------------

function moderator(ctx: ServiceContext, actor: Actor, action: string, target: { type: string; id?: string; label?: string }): UserActor {
  return requireRoles(ctx, actor, moderatorRoles, action, target);
}

const requireReason = (raw: string | undefined) => {
  const reason = (raw ?? "").trim().slice(0, 500);
  if (!reason) throw new AppError("validation", "入力内容を確認してください。", "reason_required", { reason: "理由を入力してください。" });
  return reason;
};

function moderationAudit(ctx: ServiceContext, tx: Parameters<typeof recordAudit>[0], who: UserActor, action: AuditAction, target: { type: string; id: string; label?: string }, note?: string) {
  recordAudit(tx, { actor: toAuditActor(who), action, target, result: "success", note, ip: ctx.ip, at: ctx.now });
}

/** AC-66.01: reported or hidden comments, the oldest first report first. */
export function listModerationQueue(ctx: ServiceContext, actor: Actor) {
  moderator(ctx, actor, "comment.queue", { type: "comment" });
  const firstReport = ctx.db
    .select({ commentId: commentReports.commentId, first: min(commentReports.createdAt).as("first"), n: count().as("n") })
    .from(commentReports)
    .groupBy(commentReports.commentId)
    .as("first_report");
  const rows = ctx.db
    .select({ comment: comments, article: { id: articles.id, title: articles.title, slug: articles.slug, status: articles.status, commentsClosed: articles.commentsClosed }, author: { email: users.email, displayName: users.displayName, deletedAt: users.deletedAt, role: users.role }, firstReport: firstReport.first, reportCount: firstReport.n })
    .from(comments)
    .innerJoin(articles, eq(articles.id, comments.articleId))
    .innerJoin(users, eq(users.id, comments.userId))
    .leftJoin(firstReport, eq(firstReport.commentId, comments.id))
    .where(sql`${firstReport.commentId} IS NOT NULL OR ${comments.hiddenAt} IS NOT NULL`)
    .orderBy(sql`coalesce(${firstReport.first}, ${comments.hiddenAt})`, asc(comments.createdAt), sql`${comments}.rowid`)
    .all();
  const ids = rows.map((r) => r.comment.id);
  const reports = ids.length ? ctx.db.select().from(commentReports).where(inArray(commentReports.commentId, ids)).orderBy(asc(commentReports.createdAt), sql`${commentReports}.rowid`).all() : [];
  return rows.map((r) => ({
    ...r.comment,
    authorName: displayName(r.author),
    authorEmail: r.author.email,
    article: r.article,
    reportCount: r.reportCount ?? 0,
    reports: reports.filter((rep) => rep.commentId === r.comment.id).map((rep) => ({ reason: rep.reason, createdAt: rep.createdAt })),
  }));
}

export function hideComment(ctx: ServiceContext, actor: Actor, commentId: string, rawReason: string): void {
  const { comment } = loadComment(ctx, commentId);
  const who = moderator(ctx, actor, "comment.hide", commentTarget(comment));
  const reason = requireReason(rawReason);
  ctx.db.transaction((tx) => {
    tx.update(comments).set({ hiddenAt: ctx.now, hiddenBy: who.user.id, hiddenReason: reason }).where(eq(comments.id, comment.id)).run();
    moderationAudit(ctx, tx, who, "comment.hide", commentTarget(comment), reason);
  });
}

/** Restores a hidden comment, or clears the reports of a visible one ("no problem"). */
export function restoreComment(ctx: ServiceContext, actor: Actor, commentId: string, rawReason?: string): void {
  const { comment } = loadComment(ctx, commentId);
  const who = moderator(ctx, actor, "comment.restore", commentTarget(comment));
  ctx.db.transaction((tx) => {
    tx.update(comments).set({ hiddenAt: null, hiddenBy: null, hiddenReason: null }).where(eq(comments.id, comment.id)).run();
    tx.delete(commentReports).where(eq(commentReports.commentId, comment.id)).run();
    moderationAudit(ctx, tx, who, "comment.restore", commentTarget(comment), rawReason?.trim() || (comment.hiddenAt ? "restored" : "reports dismissed"));
  });
}

/** AC-66.03: permanent; the audit record keeps the trace. */
export function deleteComment(ctx: ServiceContext, actor: Actor, commentId: string, rawReason: string): void {
  const { comment } = loadComment(ctx, commentId);
  const who = moderator(ctx, actor, "comment.delete", commentTarget(comment));
  const reason = requireReason(rawReason);
  ctx.db.transaction((tx) => {
    tx.delete(comments).where(eq(comments.id, comment.id)).run();
    moderationAudit(ctx, tx, who, "comment.delete", commentTarget(comment), reason);
  });
}

/** AC-66.04: closing keeps existing comments; nobody can post until reopened. */
export function setCommentsClosed(ctx: ServiceContext, actor: Actor, articleId: string, closed: boolean, rawReason?: string): void {
  const article = ctx.db.select().from(articles).where(eq(articles.id, articleId)).get();
  if (!article) throw notFound();
  const target = { type: "article", id: article.id, label: article.slug };
  const who = moderator(ctx, actor, closed ? "comment.close" : "comment.reopen", target);
  const reason = closed ? requireReason(rawReason) : rawReason?.trim() || undefined;
  if (article.commentsClosed === closed) return;
  ctx.db.transaction((tx) => {
    tx.update(articles).set({ commentsClosed: closed }).where(eq(articles.id, article.id)).run();
    moderationAudit(ctx, tx, who, closed ? "comment.close" : "comment.reopen", target, reason);
  });
}

/** Number of comments waiting for a moderator (header badge). */
export function moderationQueueSize(ctx: Pick<ServiceContext, "db">): number {
  const [{ n }] = ctx.db
    .select({ n: sql<number>`count(distinct ${commentReports.commentId})` })
    .from(commentReports)
    .innerJoin(comments, eq(comments.id, commentReports.commentId))
    .where(sql`${comments.hiddenAt} IS NULL`)
    .all();
  return n;
}


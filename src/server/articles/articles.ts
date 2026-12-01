import "server-only";

import { randomUUID } from "node:crypto";

import { and, asc, count, desc, eq, inArray, isNull, ne, sql, type SQL } from "drizzle-orm";

import {
  articleActions,
  authorRoles,
  canAuthor,
  canSeeArticle,
  deleteCheck,
  editorialViewerRoles,
  withdrawableStatuses,
} from "@/server/articles/access";
import { categorySlugOf, composeSlug, newPublicId } from "@/server/articles/slugs";
import { recordAudit, type AuditAction } from "@/server/audit/audit-log";
import { deny, requireRoles, requireUser, toAuditActor, type Actor, type UserActor } from "@/server/auth/actor";
import { writeBodyVersion, type Tx } from "@/server/content/article-content";
import { estimateReadingMinutes, imageSources, visibleCharCount } from "@/server/content/html-text";
import { sanitizeArticleHtml } from "@/server/content/sanitize";
import { contentStoreOf, mediaStoreOf, type ServiceContext } from "@/server/context";
import {
  articleImages,
  articleRevisions,
  articles,
  articleStatuses,
  categories,
  users,
  type Article,
  type ArticleRevision,
} from "@/server/db/schema";
import { checkArticleTopic } from "@/server/categories/topics";
import { AppError } from "@/server/errors";
import { removeFromIndex } from "@/server/search/index-events";

/**
 * Article authoring (US-20 … US-24). Every operation checks permission on
 * the server (403 + audit), then the lifecycle state (409, no audit), then
 * validates input (400).
 *
 * Agreed behaviours:
 * - Viewing an article you may not see returns 404, not 403, so existence is
 *   not revealed (AC-20.11, AC-24.05). Writing to it is a 403 + audit (AC-21.01).
 * - Editing an article that is not a draft is a 409 "withdraw first" (AC-21.05).
 * - A draft needs only a title (and slug) to be saved; required fields are
 *   checked at submission (AC-20.12, US-23). Whitespace-only content is empty (AC-23.04).
 * - "My articles" always uses the caller as owner; any owner parameter is ignored (AC-24.07).
 * - Cancelling a revision is only possible in rev_draft (AC-21.12).
 */

// ---------------------------------------------------------------------------
// Input & validation
// ---------------------------------------------------------------------------

export type ArticleInput = {
  title?: string;
  /** The words part of the URL (e.g. "land-law-housing"); the full slug is composed by the system. */
  slug?: string;
  categoryId?: string | null;
  topic?: string | null;
  sapo?: string | null;
  coverImageUrl?: string | null;
  coverImageAlt?: string | null;
  coverImageCaption?: string | null;
  /** Comma / newline separated, or an array. */
  keywords?: string | string[];
  readingTimeMinutes?: number | string | null;
  /** HTML from the editor. Omit to keep the current body. */
  body?: string;
};

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const clean = (value: string | null | undefined, max: number) => {
  const trimmed = (value ?? "").trim();
  return trimmed ? trimmed.slice(0, max) : null;
};

function parseKeywords(value: ArticleInput["keywords"]): string[] {
  const list = Array.isArray(value) ? value : (value ?? "").split(/[,、\n]/);
  return [...new Set(list.map((k) => k.trim()).filter(Boolean))].slice(0, 20).map((k) => k.slice(0, 40));
}

/** Latin-only slug suggestion (Vietnamese diacritics folded); Japanese titles need a manual slug. */
export function suggestSlug(title: string): string {
  return title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

type Normalised = {
  title: string;
  slugBase: string;
  categoryId: string | null;
  topic: string | null;
  sapo: string | null;
  coverImageUrl: string | null;
  coverImageAlt: string | null;
  coverImageCaption: string | null;
  keywords: string[];
  readingTimeMinutes: number | null;
};

type EditableFields = { title: string; slugBase: string | null } &
  Partial<Pick<Article, "categoryId" | "topic" | "sapo" | "coverImageUrl" | "coverImageAlt" | "coverImageCaption" | "keywords" | "readingTimeMinutes">>;

function normalise(ctx: ServiceContext, input: ArticleInput, current?: EditableFields): Normalised {
  const fields: Record<string, string> = {};
  const title = clean(input.title ?? current?.title, 200) ?? "";
  if (!title) fields.title = "タイトルを入力してください。";

  let slugBase = (input.slug ?? current?.slugBase ?? "").trim().toLowerCase();
  if (!slugBase) slugBase = suggestSlug(title);
  if (!slugBase) fields.slug = "URL用の英字（半角英数字とハイフン）を入力してください。";
  else if (!SLUG_RE.test(slugBase) || slugBase.length < 3 || slugBase.length > 80) {
    fields.slug = "URL用の英字は半角英小文字・数字・ハイフンで3〜80文字にしてください。";
  }

  const categoryId = input.categoryId === undefined ? (current?.categoryId ?? null) : clean(input.categoryId, 64);
  if (categoryId && !ctx.db.select({ id: categories.id }).from(categories).where(eq(categories.id, categoryId)).get()) {
    fields.categoryId = "カテゴリが正しくありません。";
  }

  const pick = <K extends keyof ArticleInput & keyof EditableFields>(key: K, max: number) =>
    input[key] === undefined ? ((current?.[key] as string | null | undefined) ?? null) : clean(input[key] as string | null, max);

  const coverImageUrl = pick("coverImageUrl", 500);
  if (coverImageUrl && !mediaStoreOf(ctx).keyFromUrl(coverImageUrl) && !/^https:\/\//.test(coverImageUrl)) {
    fields.coverImageUrl = "画像はアップロードするか、https のURLを指定してください。";
  }

  let readingTimeMinutes: number | null = current?.readingTimeMinutes ?? null;
  if (input.readingTimeMinutes !== undefined) {
    const raw = input.readingTimeMinutes === null || input.readingTimeMinutes === "" ? null : Number(input.readingTimeMinutes);
    if (raw !== null && (!Number.isInteger(raw) || raw < 1 || raw > 240)) fields.readingTimeMinutes = "1〜240の整数で入力してください。";
    readingTimeMinutes = raw;
  }

  // ASM-07: a topic must come from the category's managed list (US-61).
  const topic = pick("topic", 80);
  const topicError = checkArticleTopic(ctx.db, categoryId, topic, current ? { categoryId: current.categoryId ?? null, topic: current.topic ?? null } : null);
  if (topicError) fields.topic = topicError;

  if (Object.keys(fields).length) throw new AppError("validation", "入力内容を確認してください。", "invalid_article", fields);
  return {
    title,
    slugBase,
    categoryId,
    topic,
    sapo: pick("sapo", 500),
    coverImageUrl,
    coverImageAlt: pick("coverImageAlt", 300),
    coverImageCaption: pick("coverImageCaption", 300),
    keywords: input.keywords === undefined ? (current?.keywords ?? []) : parseKeywords(input.keywords),
    readingTimeMinutes,
  };
}

/** US-23 required fields. Returns per-field messages (empty when complete). */
export function missingRequiredFields(fields: {
  title: string | null;
  categoryId: string | null;
  bodyHtml: string;
  coverImageUrl: string | null;
  coverImageAlt: string | null;
}): Record<string, string> {
  const missing: Record<string, string> = {};
  if (!fields.title?.trim()) missing.title = "タイトルが入力されていません。";
  if (!fields.categoryId) missing.categoryId = "カテゴリが選択されていません。";
  if (visibleCharCount(fields.bodyHtml) === 0) missing.body = "本文が入力されていません。";
  if (!fields.coverImageUrl) missing.coverImageUrl = "メイン画像が設定されていません。";
  else if (!fields.coverImageAlt?.trim()) missing.coverImageAlt = "メイン画像の代替テキスト（alt）が入力されていません。";
  return missing;
}

// ---------------------------------------------------------------------------
// Loading & guards
// ---------------------------------------------------------------------------

const notFound = () => new AppError("not_found", "記事が見つかりません。");

function loadArticle(ctx: ServiceContext, id: string): Article {
  const article = ctx.db.select().from(articles).where(eq(articles.id, id)).get();
  if (!article) throw notFound();
  return article;
}

function openRevisionOf(ctx: Pick<ServiceContext, "db">, articleId: string): ArticleRevision | null {
  return (
    ctx.db
      .select()
      .from(articleRevisions)
      .where(and(eq(articleRevisions.articleId, articleId), isNull(articleRevisions.closedAt)))
      .get() ?? null
  );
}

const articleTarget = (article: Pick<Article, "id" | "slug">) => ({ type: "article", id: article.id, label: article.slug });

/**
 * For writes: role first (reviewer / member / anonymous → 403 + audit), then
 * visibility (an article you may not see is 404), then ownership (403 + audit).
 */
function authorizeWrite(ctx: ServiceContext, actor: Actor, article: Article, attempted: string): UserActor {
  const author = requireRoles(ctx, actor, authorRoles, attempted, articleTarget(article));
  if (article.status === "deleted" && attempted !== "article.restore") throw notFound();
  if (!canAuthor(author.user, article)) deny(ctx, actor, attempted, articleTarget(article));
  return author;
}

function audit(ctx: ServiceContext, tx: Parameters<typeof recordAudit>[0], actor: UserActor, action: AuditAction, target: { type: string; id: string; label?: string | null }, note?: string) {
  recordAudit(tx, { actor: toAuditActor(actor), action, target, result: "success", note, ip: ctx.ip, at: ctx.now });
}

/** Rebuilds the image references of one article / revision (cover + body). */
function syncImageRefs(ctx: ServiceContext, tx: Tx, owner: { type: "article" | "revision"; id: string; articleId: string }, coverUrl: string | null, bodyHtml: string | null) {
  const media = mediaStoreOf(ctx);
  const keys = new Set(
    [coverUrl, ...(bodyHtml === null ? [] : imageSources(bodyHtml))]
      .map((url) => (url ? media.keyFromUrl(url) : null))
      .filter((key): key is string => Boolean(key))
  );
  tx.delete(articleImages).where(and(eq(articleImages.ownerType, owner.type), eq(articleImages.ownerId, owner.id))).run();
  for (const imageKey of keys) {
    tx.insert(articleImages).values({ ownerType: owner.type, ownerId: owner.id, articleId: owner.articleId, imageKey }).run();
  }
}

async function readBody(ctx: ServiceContext, contentKey: string | null): Promise<string> {
  return contentKey ? contentStoreOf(ctx).get(contentKey) : "";
}

// ---------------------------------------------------------------------------
// Create / edit (US-20, US-21)
// ---------------------------------------------------------------------------

export async function createArticle(ctx: ServiceContext, actor: Actor, input: ArticleInput): Promise<{ id: string; slug: string }> {
  const author = requireRoles(ctx, actor, authorRoles, "article.create", { type: "article", label: input.slug ?? input.title ?? null });
  const data = normalise(ctx, input);
  const id = randomUUID();
  const publicId = newPublicId(ctx.db);
  const slug = composeSlug(categorySlugOf(ctx.db, data.categoryId), data.slugBase, publicId);
  const body = input.body ?? "";
  const insert = (tx: Tx, contentKey: string | null, html: string | null) => {
    tx.insert(articles)
      .values({
        id,
        ...data,
        publicId,
        slug,
        readingTimeMinutes: data.readingTimeMinutes ?? (html ? estimateReadingMinutes(html) : null),
        authorId: author.user.id,
        lastEditorId: author.user.id,
        status: "draft",
        contentKey,
        createdAt: ctx.now,
        updatedAt: ctx.now,
      })
      .run();
    syncImageRefs(ctx, tx, { type: "article", id, articleId: id }, data.coverImageUrl, html);
    audit(ctx, tx, author, "article.create", { type: "article", id, label: slug });
  };

  if (visibleCharCount(body) > 0 || imageSources(body).length > 0) {
    await writeBodyVersion(ctx.db, contentStoreOf(ctx), { articleId: id, html: body, actorId: author.user.id, now: ctx.now, commit: insert });
  } else {
    ctx.db.transaction((tx) => insert(tx, null, null));
  }
  return { id, slug };
}

export async function updateArticle(ctx: ServiceContext, actor: Actor, id: string, input: ArticleInput): Promise<void> {
  const article = loadArticle(ctx, id);
  const author = authorizeWrite(ctx, actor, article, "article.update");
  if (article.status === "published") {
    throw new AppError("conflict", "公開中の記事は修正版を作成して編集してください。", "use_revision");
  }
  if (article.status !== "draft") {
    throw new AppError("conflict", "この記事は下書きに戻してから編集してください。", "withdraw_first");
  }
  if (input.slug !== undefined && input.slug.trim().toLowerCase() !== (article.slugBase ?? "") && article.slugLocked) {
    throw new AppError("validation", "公開済みの記事のスラッグは変更できません。", "slug_locked", { slug: "スラッグは初回公開後に固定されます。" });
  }
  const data = normalise(ctx, input, article);
  // Until the first publish the URL follows category and words; afterwards it is frozen (DEC-20).
  const slug = article.slugLocked ? article.slug : composeSlug(categorySlugOf(ctx.db, data.categoryId), data.slugBase, article.publicId!);

  const commit = (tx: Tx, contentKey: string | null, html: string | null) => {
    tx.update(articles)
      .set({ ...data, slugBase: article.slugLocked ? article.slugBase : data.slugBase, slug, contentKey, lastEditorId: author.user.id, updatedAt: ctx.now })
      .where(eq(articles.id, id))
      .run();
    syncImageRefs(ctx, tx, { type: "article", id, articleId: id }, data.coverImageUrl, html);
    audit(ctx, tx, author, "article.update", articleTarget({ id, slug }));
  };

  const current = await readBody(ctx, article.contentKey);
  const bodyChanged = input.body !== undefined && sanitizeArticleHtml(input.body) !== current;
  if (bodyChanged) {
    await writeBodyVersion(ctx.db, contentStoreOf(ctx), {
      articleId: id,
      html: input.body!,
      actorId: author.user.id,
      now: ctx.now,
      commit: (tx, key, html) => commit(tx, key, html),
    });
  } else {
    ctx.db.transaction((tx) => commit(tx, article.contentKey, current));
  }
}

/** PERM-08 / TRANS-04, 10, 11, 14: back to draft; a schedule is cancelled with it. */
export function withdrawToDraft(ctx: ServiceContext, actor: Actor, id: string): void {
  const article = loadArticle(ctx, id);
  const author = authorizeWrite(ctx, actor, article, "article.withdraw");
  if (!(withdrawableStatuses as readonly string[]).includes(article.status)) {
    throw new AppError("conflict", "この状態の記事は下書きに戻せません。", "not_withdrawable");
  }
  ctx.db.transaction((tx) => {
    tx.update(articles)
      .set({ status: "draft", scheduledAt: null, scheduledBy: null, approvedBy: null, approvedAt: null, lastEditorId: author.user.id, updatedAt: ctx.now })
      .where(eq(articles.id, id))
      .run();
    if (article.status === "scheduled") audit(ctx, tx, author, "article.cancel_schedule", articleTarget(article), "withdrawn to draft");
    audit(ctx, tx, author, "article.withdraw", articleTarget(article), `${article.status}→draft`);
  });
}

// ---------------------------------------------------------------------------
// Delete & trash (US-22, US-25)
// ---------------------------------------------------------------------------

export function deleteArticle(ctx: ServiceContext, actor: Actor, id: string): { purgeAfter: Date } {
  const article = loadArticle(ctx, id);
  const author = requireRoles(ctx, actor, authorRoles, "article.delete", articleTarget(article));
  if (article.status === "deleted") throw notFound();
  const check = deleteCheck(author.user, article);
  if (!check.allowed) {
    if (check.kind === "forbidden") deny(ctx, actor, "article.delete", articleTarget(article), check.reason);
    throw new AppError("conflict", check.reason, "withdraw_first");
  }

  const purgeAfter = new Date(ctx.now.getTime() + ctx.config.trash.retentionDays * 24 * 60 * 60 * 1000);
  ctx.db.transaction((tx) => {
    // An admin deleting a published article unpublishes it first (TRANS-16, AC-22.08).
    if (article.status === "published") audit(ctx, tx, author, "article.unpublish", articleTarget(article), "auto-unpublish before delete");
    removeFromIndex(tx, id);
    tx.update(articles)
      .set({ status: "deleted", deletedAt: ctx.now, purgeAfter, scheduledAt: null, updatedAt: ctx.now, lastEditorId: author.user.id })
      .where(eq(articles.id, id))
      .run();
    tx.update(articleRevisions)
      .set({ closedAt: ctx.now, closeReason: "cancelled" })
      .where(and(eq(articleRevisions.articleId, id), isNull(articleRevisions.closedAt)))
      .run();
    audit(ctx, tx, author, "article.delete", articleTarget(article), `previous status ${article.status}`);
  });
  return { purgeAfter };
}

export function listTrash(ctx: ServiceContext, actor: Actor) {
  requireRoles(ctx, actor, ["system-admin", "admin"], "article.trash.view", { type: "article" });
  return ctx.db
    .select({
      id: articles.id,
      title: articles.title,
      slug: articles.slug,
      authorEmail: sql<string>`coalesce(${users.deletedEmail}, ${users.email})`,
      deletedAt: articles.deletedAt,
      purgeAfter: articles.purgeAfter,
      wasPublished: sql<boolean>`${articles.originalPublishedAt} IS NOT NULL`,
    })
    .from(articles)
    .innerJoin(users, eq(users.id, articles.authorId))
    .where(eq(articles.status, "deleted"))
    .orderBy(asc(articles.purgeAfter))
    .all();
}

/** TRANS-17: back to draft (never straight to published), only within the retention period. */
export function restoreArticle(ctx: ServiceContext, actor: Actor, id: string): void {
  const admin = requireRoles(ctx, actor, ["system-admin", "admin"], "article.restore", { type: "article", id });
  const article = loadArticle(ctx, id);
  if (article.status !== "deleted") throw new AppError("conflict", "この記事は削除されていません。", "not_deleted");
  if (!article.purgeAfter || article.purgeAfter < ctx.now) throw notFound();
  ctx.db.transaction((tx) => {
    tx.update(articles)
      .set({ status: "draft", deletedAt: null, purgeAfter: null, updatedAt: ctx.now, lastEditorId: admin.user.id })
      .where(eq(articles.id, id))
      .run();
    audit(ctx, tx, admin, "article.restore", articleTarget(article));
  });
}

// ---------------------------------------------------------------------------
// Submit for review (US-23)
// ---------------------------------------------------------------------------

export async function submitForReview(ctx: ServiceContext, actor: Actor, id: string): Promise<void> {
  const article = loadArticle(ctx, id);
  const author = authorizeWrite(ctx, actor, article, "article.submit_review");
  if (article.status !== "draft") throw new AppError("conflict", "下書きの記事のみ審査に提出できます。", "not_draft");

  const missing = missingRequiredFields({ ...article, bodyHtml: await readBody(ctx, article.contentKey) });
  if (Object.keys(missing).length) {
    throw new AppError("validation", `審査に提出できません：${Object.values(missing).join(" ")}`, "missing_fields", missing);
  }
  ctx.db.transaction((tx) => {
    const moved = tx
      .update(articles)
      .set({ status: "in_review", lastRejectionReason: null, submittedAt: ctx.now, updatedAt: ctx.now })
      .where(and(eq(articles.id, id), eq(articles.status, "draft")))
      .returning({ id: articles.id })
      .all();
    if (moved.length !== 1) throw new AppError("conflict", "下書きの記事のみ審査に提出できます。", "not_draft");
    audit(ctx, tx, author, "article.submit_review", articleTarget(article));
  });
}

// ---------------------------------------------------------------------------
// Revisions of published articles (US-21, TRANS-21 … 29)
// ---------------------------------------------------------------------------

export function createRevision(ctx: ServiceContext, actor: Actor, articleId: string): { revisionId: string } {
  const article = loadArticle(ctx, articleId);
  const author = authorizeWrite(ctx, actor, article, "article.revision.create");
  if (article.status !== "published") throw new AppError("conflict", "修正版は公開中の記事にのみ作成できます。", "not_published");
  if (openRevisionOf(ctx, articleId)) {
    throw new AppError("conflict", "この記事には完了していない修正版があります。", "revision_open");
  }
  const revisionId = randomUUID();
  try {
    ctx.db.transaction((tx) => {
      tx.insert(articleRevisions)
        .values({
          id: revisionId,
          articleId,
          status: "rev_draft",
          title: article.title,
          categoryId: article.categoryId,
          topic: article.topic,
          sapo: article.sapo,
          coverImageUrl: article.coverImageUrl,
          coverImageAlt: article.coverImageAlt,
          coverImageCaption: article.coverImageCaption,
          keywords: article.keywords,
          readingTimeMinutes: article.readingTimeMinutes,
          contentKey: article.contentKey,
          createdBy: author.user.id,
          createdAt: ctx.now,
          updatedAt: ctx.now,
          lastEditorId: author.user.id,
        })
        .run();
      const refs = tx.select().from(articleImages).where(and(eq(articleImages.ownerType, "article"), eq(articleImages.ownerId, articleId))).all();
      for (const ref of refs) tx.insert(articleImages).values({ ...ref, ownerType: "revision", ownerId: revisionId }).run();
      audit(ctx, tx, author, "article.revision.create", articleTarget(article), `revision ${revisionId}`);
    });
  } catch (error) {
    if (String(error).includes("UNIQUE")) throw new AppError("conflict", "この記事には完了していない修正版があります。", "revision_open");
    throw error;
  }
  return { revisionId };
}

function loadOpenRevision(ctx: ServiceContext, articleId: string): ArticleRevision {
  const revision = openRevisionOf(ctx, articleId);
  if (!revision) throw new AppError("not_found", "修正版が見つかりません。");
  return revision;
}

export async function updateRevision(ctx: ServiceContext, actor: Actor, articleId: string, input: ArticleInput): Promise<void> {
  const article = loadArticle(ctx, articleId);
  const author = authorizeWrite(ctx, actor, article, "article.revision.update");
  const revision = loadOpenRevision(ctx, articleId);
  if (revision.status !== "rev_draft") throw new AppError("conflict", "審査中の修正版は編集できません。", "revision_not_draft");
  // The slug is locked once published; a revision can never change it (AC-21.15).
  if (input.slug !== undefined && input.slug.trim().toLowerCase() !== (article.slugBase ?? "")) {
    throw new AppError("validation", "公開済みの記事のスラッグは変更できません。", "slug_locked", { slug: "スラッグは初回公開後に固定されます。" });
  }
  const { status: _status, ...revisionFields } = revision;
  void _status;
  const data = normalise(ctx, { ...input, slug: article.slugBase ?? "" }, { ...revisionFields, slugBase: article.slugBase });
  const { slugBase: _slugBase, ...fields } = data;
  void _slugBase;

  const commit = (tx: Tx, contentKey: string | null, html: string | null) => {
    tx.update(articleRevisions)
      .set({ ...fields, contentKey, lastEditorId: author.user.id, updatedAt: ctx.now })
      .where(eq(articleRevisions.id, revision.id))
      .run();
    syncImageRefs(ctx, tx, { type: "revision", id: revision.id, articleId }, fields.coverImageUrl, html);
    audit(ctx, tx, author, "article.revision.update", articleTarget(article), `revision ${revision.id}`);
  };

  const current = await readBody(ctx, revision.contentKey);
  if (input.body !== undefined && sanitizeArticleHtml(input.body) !== current) {
    await writeBodyVersion(ctx.db, contentStoreOf(ctx), {
      articleId,
      revisionId: revision.id,
      html: input.body,
      actorId: author.user.id,
      now: ctx.now,
      commit: (tx, key, html) => commit(tx, key, html),
    });
  } else {
    ctx.db.transaction((tx) => commit(tx, revision.contentKey, current));
  }
}

export function cancelRevision(ctx: ServiceContext, actor: Actor, articleId: string): void {
  const article = loadArticle(ctx, articleId);
  const author = authorizeWrite(ctx, actor, article, "article.revision.cancel");
  const revision = loadOpenRevision(ctx, articleId);
  if (revision.status !== "rev_draft") {
    throw new AppError("conflict", "審査に提出済みの修正版は取り消せません。差し戻しを待つか、レビュアーに依頼してください。", "revision_not_draft");
  }
  ctx.db.transaction((tx) => {
    tx.update(articleRevisions).set({ closedAt: ctx.now, closeReason: "cancelled" }).where(eq(articleRevisions.id, revision.id)).run();
    tx.delete(articleImages).where(and(eq(articleImages.ownerType, "revision"), eq(articleImages.ownerId, revision.id))).run();
    audit(ctx, tx, author, "article.revision.cancel", articleTarget(article), `revision ${revision.id}`);
  });
}

export async function submitRevision(ctx: ServiceContext, actor: Actor, articleId: string): Promise<void> {
  const article = loadArticle(ctx, articleId);
  const author = authorizeWrite(ctx, actor, article, "article.submit_review");
  const revision = loadOpenRevision(ctx, articleId);
  if (revision.status !== "rev_draft") throw new AppError("conflict", "下書きの修正版のみ審査に提出できます。", "revision_not_draft");
  const missing = missingRequiredFields({ ...revision, bodyHtml: await readBody(ctx, revision.contentKey) });
  if (Object.keys(missing).length) {
    throw new AppError("validation", `審査に提出できません：${Object.values(missing).join(" ")}`, "missing_fields", missing);
  }
  ctx.db.transaction((tx) => {
    tx.update(articleRevisions)
      .set({ status: "rev_in_review", lastRejectionReason: null, submittedAt: ctx.now, updatedAt: ctx.now })
      .where(eq(articleRevisions.id, revision.id))
      .run();
    audit(ctx, tx, author, "article.submit_review", articleTarget(article), `revision ${revision.id}`);
  });
}

// ---------------------------------------------------------------------------
// Reads for the editor (US-24)
// ---------------------------------------------------------------------------

export async function getArticleForEditor(ctx: ServiceContext, actor: Actor, id: string) {
  const viewer = requireUser(ctx, actor, "article.view", { type: "article", id });
  const article = ctx.db.select().from(articles).where(eq(articles.id, id)).get();
  // Not found and not allowed look the same (AC-20.11).
  if (!article || !canSeeArticle(viewer.user, article)) throw notFound();
  const revision = openRevisionOf(ctx, id);
  const owner = ctx.db.select({ email: users.email, deletedEmail: users.deletedEmail, displayName: users.displayName }).from(users).where(eq(users.id, article.authorId)).get();
  return {
    article,
    body: await readBody(ctx, article.contentKey),
    revision,
    revisionBody: revision ? await readBody(ctx, revision.contentKey) : null,
    owner: { label: owner?.displayName ?? owner?.deletedEmail ?? owner?.email ?? "—", isSelf: article.authorId === viewer.user.id },
    actions: articleActions(viewer.user, article, revision),
  };
}

/**
 * Categories offered in the editor and filters: visible ones in navigation
 * order, plus `includeId` (an article's current category) even if hidden.
 */
export function listCategories(ctx: Pick<ServiceContext, "db">, options: { includeId?: string | null } = {}) {
  return ctx.db
    .select({ id: categories.id, name: categories.name, slug: categories.slug })
    .from(categories)
    .where(options.includeId ? sql`(${categories.hidden} = 0 OR ${categories.id} = ${options.includeId})` : eq(categories.hidden, false))
    .orderBy(asc(categories.position), asc(categories.name))
    .all();
}

export type ArticleListQuery = { status?: string; q?: string; page?: number };

const PAGE_SIZE = 20;

function listQuery(ctx: ServiceContext, conditions: SQL[], query: ArticleListQuery) {
  if (query.status && (articleStatuses as readonly string[]).includes(query.status)) {
    conditions.push(eq(articles.status, query.status as Article["status"]));
  }
  const q = query.q?.trim().toLowerCase();
  if (q) {
    const pattern = `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    conditions.push(sql`(lower(${articles.title}) LIKE ${pattern} ESCAPE '\\' OR ${articles.slug} LIKE ${pattern} ESCAPE '\\')`);
  }
  const where = and(...conditions);
  const page = Math.max(1, Math.floor(query.page ?? 1));
  const rows = ctx.db
    .select({
      id: articles.id,
      title: articles.title,
      slug: articles.slug,
      status: articles.status,
      categoryName: categories.name,
      updatedAt: articles.updatedAt,
      lastRejectionReason: articles.lastRejectionReason,
      authorLabel: sql<string>`coalesce(${users.displayName}, ${users.deletedEmail}, ${users.email})`,
      revisionStatus: articleRevisions.status,
      revisionRejectionReason: articleRevisions.lastRejectionReason,
    })
    .from(articles)
    .innerJoin(users, eq(users.id, articles.authorId))
    .leftJoin(categories, eq(categories.id, articles.categoryId))
    .leftJoin(articleRevisions, and(eq(articleRevisions.articleId, articles.id), isNull(articleRevisions.closedAt)))
    .where(where)
    .orderBy(desc(articles.updatedAt))
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE)
    .all();
  const [{ total }] = ctx.db.select({ total: count() }).from(articles).where(where).all();
  return { rows, total, page, pageSize: PAGE_SIZE };
}

/** The caller's own articles, every status except deleted (AC-24.01/02/06/07). */
export function listMyArticles(ctx: ServiceContext, actor: Actor, query: ArticleListQuery = {}) {
  const me = requireRoles(ctx, actor, editorialViewerRoles, "article.list_own", { type: "article" });
  return listQuery(ctx, [eq(articles.authorId, me.user.id), ne(articles.status, "deleted")], query);
}

/** Every non-deleted article — for reviewers, admins and system admins. */
export function listAllArticles(ctx: ServiceContext, actor: Actor, query: ArticleListQuery = {}) {
  requireRoles(ctx, actor, ["system-admin", "admin", "reviewer"], "article.list_all", { type: "article" });
  return listQuery(ctx, [ne(articles.status, "deleted")], query);
}

/** Batch helper for tests and the purge job. */
export function articlesByIds(ctx: Pick<ServiceContext, "db">, ids: string[]) {
  return ids.length ? ctx.db.select().from(articles).where(inArray(articles.id, ids)).all() : [];
}

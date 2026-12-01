import "server-only";

import { eq } from "drizzle-orm";

import { authorRoles } from "@/server/articles/access";
import {
  createArticle,
  getArticleForEditor,
  listCategories,
  listMyArticles,
  missingRequiredFields,
  submitForReview,
  updateArticle,
  type ArticleInput,
} from "@/server/articles/articles";
import { requireRoles, type Actor } from "@/server/auth/actor";
import { listVisibleTopics } from "@/server/categories/topics";
import type { ServiceContext } from "@/server/context";
import { articles } from "@/server/db/schema";
import { AppError } from "@/server/errors";

/**
 * Editor API (US-74): what a reporter's AI writing tool may do through a
 * token — exactly what the reporter can do in /editor, minus publishing
 * (which a reporter never could). Every article created or edited here is
 * flagged `aiAssisted`; reviewers see the flag, readers never do.
 */

const STRING_FIELDS = ["title", "slug", "categoryId", "topic", "sapo", "coverImageUrl", "coverImageAlt", "coverImageCaption", "body"] as const;

/** Accepts only the documented fields, each a string (or null where it can be cleared). */
export function parseArticleInput(raw: unknown): ArticleInput {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new AppError("validation", "リクエスト本文はJSONオブジェクトで送信してください。", "invalid_body");
  const source = raw as Record<string, unknown>;
  const input: ArticleInput = {};
  const fields: Record<string, string> = {};
  for (const key of STRING_FIELDS) {
    const value = source[key];
    if (value === undefined) continue;
    if (value === null && key !== "title" && key !== "body") (input as Record<string, unknown>)[key] = null;
    else if (typeof value === "string") (input as Record<string, unknown>)[key] = value;
    else fields[key] = "文字列で指定してください。";
  }
  if (source.keywords !== undefined) {
    if (typeof source.keywords === "string" || (Array.isArray(source.keywords) && source.keywords.every((k) => typeof k === "string"))) {
      input.keywords = source.keywords as string | string[];
    } else fields.keywords = "文字列または文字列の配列で指定してください。";
  }
  const unknown = Object.keys(source).filter((k) => !(STRING_FIELDS as readonly string[]).includes(k) && k !== "keywords");
  if (unknown.length) fields._ = `未対応の項目です：${unknown.join(", ")}`;
  if (Object.keys(fields).length) throw new AppError("validation", "入力内容を確認してください。", "invalid_fields", fields);
  return input;
}

const markAiAssisted = (ctx: ServiceContext, id: string) => ctx.db.update(articles).set({ aiAssisted: true }).where(eq(articles.id, id)).run();

/** Categories a draft may use, with their managed sub-topics (US-61). */
export function editorCategories(ctx: ServiceContext, actor: Actor) {
  requireRoles(ctx, actor, authorRoles, "api.categories", { type: "category" });
  return listCategories(ctx).map((c) => ({ id: c.id, name: c.name, slug: c.slug, topics: listVisibleTopics(ctx.db, c.id).map((t) => t.name) }));
}

export async function editorArticleStatus(ctx: ServiceContext, actor: Actor, id: string) {
  const { article, body, owner } = await getArticleForEditor(ctx, actor, id);
  // A token acts for its reporter only; other people's articles look like they do not exist (AC-20.11).
  if (!owner.isSelf) throw new AppError("not_found", "記事が見つかりません。");
  const missing = article.status === "draft" ? missingRequiredFields({ ...article, bodyHtml: body }) : {};
  return {
    id: article.id,
    title: article.title,
    slug: article.slug,
    status: article.status,
    categoryId: article.categoryId,
    topic: article.topic,
    aiAssisted: article.aiAssisted,
    lastRejectionReason: article.lastRejectionReason,
    /** Fields still missing before the draft can be submitted (empty when ready). */
    missingForReview: missing,
    editUrl: `${ctx.config.appBaseUrl}/editor/articles/${article.id}`,
    updatedAt: article.updatedAt,
  };
}

export async function editorCreateDraft(ctx: ServiceContext, actor: Actor, raw: unknown) {
  const { id } = await createArticle(ctx, actor, parseArticleInput(raw));
  markAiAssisted(ctx, id);
  return editorArticleStatus(ctx, actor, id);
}

export async function editorUpdateDraft(ctx: ServiceContext, actor: Actor, id: string, raw: unknown) {
  await editorArticleStatus(ctx, actor, id); // ownership check first
  await updateArticle(ctx, actor, id, parseArticleInput(raw));
  markAiAssisted(ctx, id);
  return editorArticleStatus(ctx, actor, id);
}

export async function editorSubmit(ctx: ServiceContext, actor: Actor, id: string) {
  await editorArticleStatus(ctx, actor, id);
  await submitForReview(ctx, actor, id);
  return editorArticleStatus(ctx, actor, id);
}

export function editorListMine(ctx: ServiceContext, actor: Actor, query: { status?: string | null; page?: string | null }) {
  const page = Number(query.page ?? 1);
  const result = listMyArticles(ctx, actor, { status: query.status ?? undefined, page: Number.isFinite(page) ? page : 1 });
  return {
    page: result.page,
    pageSize: result.pageSize,
    total: result.total,
    items: result.rows.map((r) => ({ id: r.id, title: r.title, slug: r.slug, status: r.status, category: r.categoryName, updatedAt: r.updatedAt, lastRejectionReason: r.lastRejectionReason })),
  };
}

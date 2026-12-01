import "server-only";

import { randomUUID } from "node:crypto";

import { and, asc, count, eq, max, sql } from "drizzle-orm";

import { composeSlug } from "@/server/articles/slugs";
import { recordAudit, type AuditAction } from "@/server/audit/audit-log";
import { accountAdminRoles, requireRoles, toAuditActor, type Actor, type UserActor } from "@/server/auth/actor";
import type { ServiceContext } from "@/server/context";
import type { Db } from "@/server/db/client";
import { articles, categories } from "@/server/db/schema";
import { AppError } from "@/server/errors";

/**
 * Category management (US-60, PERM-24).
 *
 * Agreed behaviours:
 * - A slug can change only while no article of the category was ever
 *   published, because published URLs contain it (ASM-05). Drafts get their
 *   URL recomposed immediately.
 * - Hidden categories leave the navigation and the editor's choices; their
 *   page is 404 but their articles stay readable (ASM-06).
 * - Only an empty category (no article in any status, trash included) can
 *   be deleted.
 */

export const CATEGORY_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export type CategoryRow = typeof categories.$inferSelect;

/** Visible categories in navigation order (header, editor, search, home). */
export function listVisibleCategories(db: Pick<Db, "select">): CategoryRow[] {
  return db.select().from(categories).where(eq(categories.hidden, false)).orderBy(asc(categories.position), asc(categories.name)).all();
}

function admin(ctx: ServiceContext, actor: Actor, action: string, target?: { id?: string; label?: string }): UserActor {
  return requireRoles(ctx, actor, accountAdminRoles, action, { type: "category", id: target?.id ?? null, label: target?.label ?? null });
}

function audit(ctx: ServiceContext, tx: Parameters<typeof recordAudit>[0], who: UserActor, action: AuditAction, category: Pick<CategoryRow, "id" | "slug">, note?: string) {
  recordAudit(tx, { actor: toAuditActor(who), action, target: { type: "category", id: category.id, label: category.slug }, result: "success", note, ip: ctx.ip, at: ctx.now });
}

function load(ctx: ServiceContext, id: string): CategoryRow {
  const row = ctx.db.select().from(categories).where(eq(categories.id, id)).get();
  if (!row) throw new AppError("not_found", "カテゴリが見つかりません。");
  return row;
}

function validate(ctx: ServiceContext, input: { name?: string; slug?: string }, exceptId?: string) {
  const fields: Record<string, string> = {};
  const name = input.name?.trim() ?? "";
  const slug = input.slug?.trim().toLowerCase() ?? "";
  if (!name || name.length > 30) fields.name = "名前は1〜30文字で入力してください。";
  if (!CATEGORY_SLUG_RE.test(slug) || slug.length < 2 || slug.length > 40) fields.slug = "スラッグは半角英小文字・数字・ハイフンで2〜40文字にしてください。";
  else {
    const other = ctx.db.select({ id: categories.id }).from(categories).where(eq(categories.slug, slug)).get();
    if (other && other.id !== exceptId) fields.slug = "このスラッグはすでに使われています。";
  }
  if (Object.keys(fields).length) throw new AppError("validation", "入力内容を確認してください。", "invalid_category", fields);
  return { name, slug };
}

/** Admin list with article counts and whether the slug is still editable. */
export function listCategoriesForAdmin(ctx: ServiceContext, actor: Actor) {
  admin(ctx, actor, "category.list");
  const rows = ctx.db
    .select({
      category: categories,
      articleCount: count(articles.id),
      publishedCount: sql<number>`coalesce(sum(case when ${articles.status} = 'published' then 1 else 0 end), 0)`,
      lockedCount: sql<number>`coalesce(sum(case when ${articles.slugLocked} = 1 then 1 else 0 end), 0)`,
    })
    .from(categories)
    .leftJoin(articles, eq(articles.categoryId, categories.id))
    .groupBy(categories.id)
    .orderBy(asc(categories.position), asc(categories.name))
    .all();
  return rows.map((r) => ({ ...r.category, articleCount: r.articleCount, publishedCount: r.publishedCount, slugEditable: r.lockedCount === 0, deletable: r.articleCount === 0 }));
}

export function createCategory(ctx: ServiceContext, actor: Actor, input: { name: string; slug: string }): CategoryRow {
  const who = admin(ctx, actor, "category.create", { label: input.slug });
  const data = validate(ctx, input);
  const id = `cat-${randomUUID().slice(0, 8)}`;
  ctx.db.transaction((tx) => {
    const [{ last }] = tx.select({ last: max(categories.position) }).from(categories).all();
    tx.insert(categories).values({ id, ...data, position: (last ?? 0) + 1, createdAt: ctx.now, updatedAt: ctx.now }).run();
    audit(ctx, tx, who, "category.create", { id, slug: data.slug }, data.name);
  });
  return load(ctx, id);
}

export function updateCategory(ctx: ServiceContext, actor: Actor, id: string, input: { name: string; slug: string }): CategoryRow {
  const current = load(ctx, id);
  const who = admin(ctx, actor, "category.update", current);
  const data = validate(ctx, input, id);

  if (data.slug !== current.slug) {
    const [{ locked }] = ctx.db
      .select({ locked: count() })
      .from(articles)
      .where(and(eq(articles.categoryId, id), eq(articles.slugLocked, true)))
      .all();
    if (locked > 0) {
      throw new AppError("validation", "公開済みの記事があるカテゴリのスラッグは変更できません。", "slug_in_use", {
        slug: "公開済みの記事のURLに含まれているため変更できません。",
      });
    }
  }

  ctx.db.transaction((tx) => {
    tx.update(categories).set({ ...data, updatedAt: ctx.now }).where(eq(categories.id, id)).run();
    if (data.slug !== current.slug) {
      // Never-published articles follow the new section slug right away.
      const drafts = tx.select({ id: articles.id, slugBase: articles.slugBase, publicId: articles.publicId }).from(articles).where(eq(articles.categoryId, id)).all();
      for (const a of drafts) {
        if (a.publicId && a.slugBase) tx.update(articles).set({ slug: composeSlug(data.slug, a.slugBase, a.publicId) }).where(eq(articles.id, a.id)).run();
      }
    }
    const changes = [current.name !== data.name && `name ${current.name}→${data.name}`, current.slug !== data.slug && `slug ${current.slug}→${data.slug}`].filter(Boolean);
    audit(ctx, tx, who, "category.update", { id, slug: data.slug }, changes.join(", ") || "no changes");
  });
  return load(ctx, id);
}

/** Moves a category one place up or down in the navigation. */
export function moveCategory(ctx: ServiceContext, actor: Actor, id: string, direction: "up" | "down"): void {
  const current = load(ctx, id);
  const who = admin(ctx, actor, "category.reorder", current);
  const ordered = ctx.db.select().from(categories).orderBy(asc(categories.position), asc(categories.name)).all();
  const index = ordered.findIndex((c) => c.id === id);
  const swapWith = ordered[direction === "up" ? index - 1 : index + 1];
  if (!swapWith) return;
  ctx.db.transaction((tx) => {
    // Re-number everything so positions stay dense and unique.
    const next = [...ordered];
    next[index] = swapWith;
    next[direction === "up" ? index - 1 : index + 1] = current;
    next.forEach((c, i) => tx.update(categories).set({ position: i + 1, updatedAt: ctx.now }).where(eq(categories.id, c.id)).run());
    audit(ctx, tx, who, "category.reorder", current, `${direction}: ${index + 1}→${direction === "up" ? index : index + 2}`);
  });
}

export function setCategoryHidden(ctx: ServiceContext, actor: Actor, id: string, hidden: boolean): void {
  const current = load(ctx, id);
  const who = admin(ctx, actor, hidden ? "category.hide" : "category.show", current);
  if (current.hidden === hidden) return;
  ctx.db.transaction((tx) => {
    tx.update(categories).set({ hidden, updatedAt: ctx.now }).where(eq(categories.id, id)).run();
    audit(ctx, tx, who, hidden ? "category.hide" : "category.show", current);
  });
}

export function deleteCategory(ctx: ServiceContext, actor: Actor, id: string): void {
  const current = load(ctx, id);
  const who = admin(ctx, actor, "category.delete", current);
  const [{ used }] = ctx.db.select({ used: count() }).from(articles).where(eq(articles.categoryId, id)).all();
  if (used > 0) {
    throw new AppError("conflict", `このカテゴリには記事が${used}本あるため削除できません（下書き・ゴミ箱を含む）。非表示にしてください。`, "category_in_use");
  }
  ctx.db.transaction((tx) => {
    tx.delete(categories).where(eq(categories.id, id)).run();
    audit(ctx, tx, who, "category.delete", current, current.name);
  });
}

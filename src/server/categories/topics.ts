import "server-only";

import { randomUUID } from "node:crypto";

import { and, asc, count, eq, max, sql } from "drizzle-orm";

import { recordAudit, type AuditAction } from "@/server/audit/audit-log";
import { accountAdminRoles, requireRoles, toAuditActor, type Actor, type UserActor } from "@/server/auth/actor";
import type { ServiceContext } from "@/server/context";
import type { Db } from "@/server/db/client";
import { articleRevisions, articles, categories, topics } from "@/server/db/schema";
import { AppError } from "@/server/errors";

/**
 * Managed sub-topics per category (US-61, PERM-24).
 *
 * Agreed behaviours:
 * - Free text is no longer accepted: an article's topic must be a visible
 *   topic of its category, or the value it already has (ASM-07).
 * - Rename and merge rewrite `articles.topic` and open revisions, drafts
 *   included (AC-61.03/04).
 * - A topic used by any article or revision cannot be deleted, only hidden
 *   (AC-61.05).
 */

export type TopicRow = typeof topics.$inferSelect;

const TOPIC_MAX = 30;

/** Visible topics of a category in order — the editor's choices. */
export function listVisibleTopics(db: Pick<Db, "select">, categoryId: string): TopicRow[] {
  return db.select().from(topics).where(and(eq(topics.categoryId, categoryId), eq(topics.hidden, false))).orderBy(asc(topics.position), asc(topics.name)).all();
}

/** Visible topics of every category, for the editor (category select drives the topic select). */
export function topicChoicesByCategory(db: Pick<Db, "select">): Record<string, string[]> {
  const rows = db.select().from(topics).where(eq(topics.hidden, false)).orderBy(asc(topics.position), asc(topics.name)).all();
  const map: Record<string, string[]> = {};
  for (const row of rows) (map[row.categoryId] ??= []).push(row.name);
  return map;
}

/**
 * Validates an article's topic (ASM-07). `current` is the value the article
 * already has: keeping it is always allowed, even if it was hidden since.
 */
export function checkArticleTopic(db: Pick<Db, "select">, categoryId: string | null, topic: string | null, current: { categoryId: string | null; topic: string | null } | null): string | null {
  if (!topic) return null;
  // Keeping the value already saved is fine, also while a draft has no category (US-23 checks that at submission).
  if (current && current.topic === topic && (current.categoryId === categoryId || !categoryId)) return null;
  if (!categoryId) return "カテゴリを選んでからサブトピックを選択してください。";
  const found = db
    .select({ id: topics.id })
    .from(topics)
    .where(and(eq(topics.categoryId, categoryId), eq(topics.name, topic), eq(topics.hidden, false)))
    .get();
  return found ? null : "サブトピックは一覧から選択してください。";
}

function admin(ctx: ServiceContext, actor: Actor, action: string, label?: string | null): UserActor {
  return requireRoles(ctx, actor, accountAdminRoles, action, { type: "topic", label: label ?? null });
}

function audit(ctx: ServiceContext, tx: Parameters<typeof recordAudit>[0], who: UserActor, action: AuditAction, topic: Pick<TopicRow, "id" | "name">, note?: string) {
  recordAudit(tx, { actor: toAuditActor(who), action, target: { type: "topic", id: topic.id, label: topic.name }, result: "success", note, ip: ctx.ip, at: ctx.now });
}

function load(ctx: ServiceContext, id: string): TopicRow {
  const row = ctx.db.select().from(topics).where(eq(topics.id, id)).get();
  if (!row) throw new AppError("not_found", "サブトピックが見つかりません。");
  return row;
}

function cleanName(ctx: ServiceContext, categoryId: string, raw: string, exceptId?: string): string {
  const name = (raw ?? "").replace(/\s+/g, " ").trim();
  let error: string | null = null;
  if (!name || [...name].length > TOPIC_MAX) error = `名前は1〜${TOPIC_MAX}文字で入力してください。`;
  else {
    const other = ctx.db.select({ id: topics.id }).from(topics).where(and(eq(topics.categoryId, categoryId), eq(topics.name, name))).get();
    if (other && other.id !== exceptId) error = "このカテゴリにはすでに同じ名前のサブトピックがあります。";
  }
  if (error) throw new AppError("validation", "入力内容を確認してください。", "invalid_topic", { name: error });
  return name;
}

/** How many articles / open revisions use each topic name of the category. */
function usage(db: Pick<Db, "select">, categoryId: string) {
  const fromArticles = db
    .select({ name: articles.topic, n: count(), published: sql<number>`sum(case when ${articles.status} = 'published' then 1 else 0 end)` })
    .from(articles)
    .where(eq(articles.categoryId, categoryId))
    .groupBy(articles.topic)
    .all();
  const fromRevisions = db
    .select({ name: articleRevisions.topic, n: count() })
    .from(articleRevisions)
    .where(eq(articleRevisions.categoryId, categoryId))
    .groupBy(articleRevisions.topic)
    .all();
  const map = new Map<string, { articles: number; published: number; revisions: number }>();
  for (const r of fromArticles) if (r.name) map.set(r.name, { articles: r.n, published: r.published ?? 0, revisions: 0 });
  for (const r of fromRevisions) if (r.name) map.set(r.name, { ...(map.get(r.name) ?? { articles: 0, published: 0 }), revisions: r.n });
  return map;
}

export function listTopicsForAdmin(ctx: ServiceContext, actor: Actor, categoryId: string) {
  admin(ctx, actor, "topic.list", categoryId);
  const category = ctx.db.select().from(categories).where(eq(categories.id, categoryId)).get();
  if (!category) throw new AppError("not_found", "カテゴリが見つかりません。");
  const used = usage(ctx.db, categoryId);
  const rows = ctx.db.select().from(topics).where(eq(topics.categoryId, categoryId)).orderBy(asc(topics.position), asc(topics.name)).all();
  return {
    category,
    topics: rows.map((t) => {
      const u = used.get(t.name) ?? { articles: 0, published: 0, revisions: 0 };
      return { ...t, articleCount: u.articles, publishedCount: u.published, revisionCount: u.revisions, deletable: u.articles + u.revisions === 0 };
    }),
  };
}

export function createTopic(ctx: ServiceContext, actor: Actor, categoryId: string, rawName: string): TopicRow {
  const who = admin(ctx, actor, "topic.create", rawName);
  if (!ctx.db.select({ id: categories.id }).from(categories).where(eq(categories.id, categoryId)).get()) throw new AppError("not_found", "カテゴリが見つかりません。");
  const name = cleanName(ctx, categoryId, rawName);
  const id = `top-${randomUUID().slice(0, 8)}`;
  ctx.db.transaction((tx) => {
    const [{ last }] = tx.select({ last: max(topics.position) }).from(topics).where(eq(topics.categoryId, categoryId)).all();
    tx.insert(topics).values({ id, categoryId, name, position: (last ?? 0) + 1, createdAt: ctx.now, updatedAt: ctx.now }).run();
    audit(ctx, tx, who, "topic.create", { id, name }, `category=${categoryId}`);
  });
  return load(ctx, id);
}

/** Rewrites the topic name on every article and revision of the category. */
function rewriteArticles(tx: Parameters<Parameters<Db["transaction"]>[0]>[0], categoryId: string, from: string, to: string): number {
  const moved = tx.update(articles).set({ topic: to }).where(and(eq(articles.categoryId, categoryId), eq(articles.topic, from))).run().changes;
  tx.update(articleRevisions).set({ topic: to }).where(and(eq(articleRevisions.categoryId, categoryId), eq(articleRevisions.topic, from))).run();
  return moved;
}

export function renameTopic(ctx: ServiceContext, actor: Actor, id: string, rawName: string): TopicRow {
  const current = load(ctx, id);
  const who = admin(ctx, actor, "topic.rename", current.name);
  const name = cleanName(ctx, current.categoryId, rawName, id);
  if (name === current.name) return current;
  ctx.db.transaction((tx) => {
    tx.update(topics).set({ name, updatedAt: ctx.now }).where(eq(topics.id, id)).run();
    const n = rewriteArticles(tx, current.categoryId, current.name, name);
    audit(ctx, tx, who, "topic.rename", { id, name }, `${current.name}→${name} (${n} articles)`);
  });
  return load(ctx, id);
}

/** Moves every use of `sourceId` to `targetId` and removes the source (AC-61.03). */
export function mergeTopic(ctx: ServiceContext, actor: Actor, sourceId: string, targetId: string): void {
  const source = load(ctx, sourceId);
  const who = admin(ctx, actor, "topic.merge", source.name);
  const target = load(ctx, targetId);
  if (target.categoryId !== source.categoryId || target.id === source.id) {
    throw new AppError("validation", "同じカテゴリの別のサブトピックを選んでください。", "invalid_merge", { targetId: "同じカテゴリの別のサブトピックを選んでください。" });
  }
  ctx.db.transaction((tx) => {
    const n = rewriteArticles(tx, source.categoryId, source.name, target.name);
    tx.delete(topics).where(eq(topics.id, source.id)).run();
    audit(ctx, tx, who, "topic.merge", target, `${source.name}→${target.name} (${n} articles)`);
  });
}

export function moveTopic(ctx: ServiceContext, actor: Actor, id: string, direction: "up" | "down"): void {
  const current = load(ctx, id);
  const who = admin(ctx, actor, "topic.reorder", current.name);
  const ordered = ctx.db.select().from(topics).where(eq(topics.categoryId, current.categoryId)).orderBy(asc(topics.position), asc(topics.name)).all();
  const index = ordered.findIndex((t) => t.id === id);
  const other = direction === "up" ? index - 1 : index + 1;
  if (other < 0 || other >= ordered.length) return;
  ctx.db.transaction((tx) => {
    const next = [...ordered];
    [next[index], next[other]] = [next[other], next[index]];
    next.forEach((t, i) => tx.update(topics).set({ position: i + 1 }).where(eq(topics.id, t.id)).run());
    audit(ctx, tx, who, "topic.reorder", current, `${direction}: ${index + 1}→${other + 1}`);
  });
}

export function setTopicHidden(ctx: ServiceContext, actor: Actor, id: string, hidden: boolean): void {
  const current = load(ctx, id);
  const who = admin(ctx, actor, hidden ? "topic.hide" : "topic.show", current.name);
  if (current.hidden === hidden) return;
  ctx.db.transaction((tx) => {
    tx.update(topics).set({ hidden, updatedAt: ctx.now }).where(eq(topics.id, id)).run();
    audit(ctx, tx, who, hidden ? "topic.hide" : "topic.show", current);
  });
}

export function deleteTopic(ctx: ServiceContext, actor: Actor, id: string): void {
  const current = load(ctx, id);
  const who = admin(ctx, actor, "topic.delete", current.name);
  const used = usage(ctx.db, current.categoryId).get(current.name);
  const n = (used?.articles ?? 0) + (used?.revisions ?? 0);
  if (n > 0) throw new AppError("conflict", `このサブトピックは${n}件の記事で使われているため削除できません。非表示にするか、別のサブトピックに統合してください。`, "topic_in_use");
  ctx.db.transaction((tx) => {
    tx.delete(topics).where(eq(topics.id, id)).run();
    audit(ctx, tx, who, "topic.delete", current);
  });
}

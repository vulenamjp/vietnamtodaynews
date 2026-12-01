import "server-only";

import { eq, sql } from "drizzle-orm";

import { htmlToText } from "@/server/content/html-text";
import { sanitizeArticleHtml } from "@/server/content/sanitize";
import type { Db } from "@/server/db/client";
import { articles, searchIndexQueue } from "@/server/db/schema";
import type { ContentStore } from "@/server/storage/content-store";

/**
 * Keeps the full-text index in step with the article lifecycle (US-48).
 *
 * - Made visible (publish, republish, revision publish, scheduled publish):
 *   `queueIndexing` inside the same transaction; `processIndexQueue` then
 *   reads the body and writes the index (right after the action, and on
 *   every job tick as a fallback).
 * - Hidden (unpublish, delete, owner account deleted): `removeFromIndex`
 *   inside the same transaction, so it is gone immediately (AC-48.09).
 */

type Writer = Pick<Db, "insert" | "delete" | "run">;

export function queueIndexing(tx: Writer, articleId: string, now: Date) {
  tx.insert(searchIndexQueue).values({ articleId, queuedAt: now }).onConflictDoUpdate({ target: searchIndexQueue.articleId, set: { queuedAt: now } }).run();
}

export function removeFromIndex(tx: Writer, articleId: string) {
  tx.delete(searchIndexQueue).where(eq(searchIndexQueue.articleId, articleId)).run();
  tx.run(sql`DELETE FROM articles_fts WHERE article_id = ${articleId}`);
}

/** Indexes queued articles that are still published. Returns how many were (re)indexed. */
export async function processIndexQueue(ctx: { db: Db; contentStore: ContentStore }): Promise<number> {
  const queued = ctx.db.select().from(searchIndexQueue).all();
  let indexed = 0;
  for (const item of queued) {
    const article = ctx.db
      .select({ id: articles.id, title: articles.title, status: articles.status, contentKey: articles.contentKey })
      .from(articles)
      .where(eq(articles.id, item.articleId))
      .get();
    // Read the body first (async), then swap the index row atomically.
    const text = article?.status === "published" && article.contentKey ? htmlToText(sanitizeArticleHtml(await ctx.contentStore.get(article.contentKey))) : null;
    ctx.db.transaction((tx) => {
      const fresh = tx.select({ status: articles.status, title: articles.title }).from(articles).where(eq(articles.id, item.articleId)).get();
      tx.run(sql`DELETE FROM articles_fts WHERE article_id = ${item.articleId}`);
      if (fresh?.status === "published" && text !== null) {
        tx.run(sql`INSERT INTO articles_fts (article_id, title, body) VALUES (${item.articleId}, ${fresh.title}, ${text.replace(/\s+/g, " ").trim()})`);
        indexed++;
      }
      // Only drop the queue entry if nobody re-queued it meanwhile.
      tx.run(sql`DELETE FROM search_index_queue WHERE article_id = ${item.articleId} AND queued_at = ${item.queuedAt.getTime()}`);
    });
  }
  return indexed;
}

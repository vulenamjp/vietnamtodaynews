import "server-only";

import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";

import { sanitizeArticleHtml } from "@/server/content/sanitize";
import type { Db } from "@/server/db/client";
import { articles, contentVersions } from "@/server/db/schema";
import type { ContentStore } from "@/server/storage/content-store";

/**
 * Saving and reading article bodies across the two stores (US-50).
 *
 * Bodies are versioned: every save writes a brand-new key and never
 * overwrites a previous file (AC-21.13). That gives the consistency
 * guarantees without a distributed transaction:
 *
 * - file write fails  → the DB is never touched (AC-50.06);
 * - DB write fails    → the new file is removed; the DB still points at the
 *                       previous, intact file (AC-50.05).
 *
 * Every version is recorded in `content_versions` so the 30-day purge can
 * remove all of them (AC-25.07).
 */

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export function newContentKey(articleId: string): string {
  return `articles/${articleId}/${Date.now().toString(36)}-${randomUUID()}.html`;
}

export type WriteBodyInput = {
  articleId: string;
  revisionId?: string | null;
  /** Raw HTML from the editor; sanitized here before storage (AC-51.01). */
  html: string;
  actorId?: string | null;
  now?: Date;
  /** Points the owning row at the new key. Runs inside the DB transaction; throwing rolls everything back. */
  commit: (tx: Tx, contentKey: string, sanitizedHtml: string) => void;
};

export async function writeBodyVersion(db: Db, store: ContentStore, input: WriteBodyInput): Promise<{ contentKey: string; html: string }> {
  const html = sanitizeArticleHtml(input.html);
  const contentKey = newContentKey(input.articleId);

  // 1) File first. If this throws, nothing in the DB has changed.
  await store.put(contentKey, html);

  // 2) Record the version and point the metadata at it, atomically.
  try {
    db.transaction((tx) => {
      tx.insert(contentVersions)
        .values({
          key: contentKey,
          articleId: input.articleId,
          revisionId: input.revisionId ?? null,
          createdAt: input.now ?? new Date(),
          createdBy: input.actorId ?? null,
        })
        .run();
      input.commit(tx, contentKey, html);
    });
  } catch (error) {
    // Roll the file side back so no orphan is left behind.
    await store.delete(contentKey).catch(() => undefined);
    throw error;
  }
  return { contentKey, html };
}

export type SaveBodyInput = {
  articleId: string;
  html: string;
  /** Metadata changes to commit in the same DB transaction as the new content key. */
  updateMetadata?: (tx: Tx, contentKey: string) => void;
};

/** Saves the body of the article itself (not a revision). */
export async function saveArticleBody(
  db: Db,
  store: ContentStore,
  input: SaveBodyInput
): Promise<{ contentKey: string; html: string }> {
  return writeBodyVersion(db, store, {
    articleId: input.articleId,
    html: input.html,
    commit: (tx, contentKey) => {
      const updated = tx
        .update(articles)
        .set({ contentKey, updatedAt: new Date() })
        .where(eq(articles.id, input.articleId))
        .returning({ id: articles.id })
        .all();
      if (updated.length !== 1) throw new Error(`Article not found: ${input.articleId}`);
      input.updateMetadata?.(tx, contentKey);
    },
  });
}

/** Reads a body through the storage service (the only read path, AC-50.04). */
export async function readArticleBody(store: ContentStore, contentKey: string): Promise<string> {
  return store.get(contentKey);
}

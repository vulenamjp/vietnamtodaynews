import "server-only";

import { and, eq, inArray, lt, sql } from "drizzle-orm";

import { recordAudit } from "@/server/audit/audit-log";
import type { Db } from "@/server/db/client";
import { articleImages, articleRevisions, articles, contentVersions, mediaAssets, savedArticles, unlockWindows, articleViews,
  comments, searchIndexQueue } from "@/server/db/schema";
import type { ContentStore } from "@/server/storage/content-store";
import type { MediaStore } from "@/server/storage/media-store";

/**
 * 30-day physical deletion (US-25, TRANS-18).
 *
 * Boundary (AC-25.07, agreed): an article is purged once *more than*
 * TRASH_RETENTION_DAYS have passed since deletion, i.e. when now > purge_after.
 * At exactly 30 days it is still restorable; one moment later it is gone.
 *
 * Removes the metadata, every HTML version and the revisions; images are
 * deleted only when no other article or revision still references them
 * (AC-25.08). Each purge is audited with the system as actor (AC-25.10).
 */
export async function purgeDeletedArticles(ctx: {
  db: Db;
  now: Date;
  contentStore: ContentStore;
  mediaStore: MediaStore;
  /** Limit the run to these articles (the e2e clean-up); the job passes none. */
  onlyIds?: string[];
}): Promise<number> {
  if (ctx.onlyIds && ctx.onlyIds.length === 0) return 0;
  const due = ctx.db
    .select({ id: articles.id, slug: articles.slug })
    .from(articles)
    .where(
      and(eq(articles.status, "deleted"), lt(articles.purgeAfter, ctx.now), ctx.onlyIds ? inArray(articles.id, ctx.onlyIds) : undefined)
    )
    .all();

  for (const article of due) {
    const versionKeys = ctx.db.select({ key: contentVersions.key }).from(contentVersions).where(eq(contentVersions.articleId, article.id)).all().map((r) => r.key);
    const imageKeys = [
      ...new Set(ctx.db.select({ key: articleImages.imageKey }).from(articleImages).where(eq(articleImages.articleId, article.id)).all().map((r) => r.key)),
    ];

    ctx.db.transaction((tx) => {
      tx.delete(articleImages).where(eq(articleImages.articleId, article.id)).run();
      tx.delete(contentVersions).where(eq(contentVersions.articleId, article.id)).run();
      tx.delete(articleRevisions).where(eq(articleRevisions.articleId, article.id)).run();
      tx.delete(unlockWindows).where(eq(unlockWindows.articleId, article.id)).run();
      tx.delete(savedArticles).where(eq(savedArticles.articleId, article.id)).run();
      tx.delete(comments).where(eq(comments.articleId, article.id)).run(); // reports cascade
      tx.delete(articleViews).where(eq(articleViews.articleId, article.id)).run();
      tx.delete(searchIndexQueue).where(eq(searchIndexQueue.articleId, article.id)).run();
      tx.run(sql`DELETE FROM articles_fts WHERE article_id = ${article.id}`);
      tx.delete(articles).where(eq(articles.id, article.id)).run();
      recordAudit(tx, {
        actor: { kind: "system", job: "article-purge" },
        action: "article.purge",
        target: { type: "article", id: article.id, label: article.slug },
        result: "success",
        note: `${versionKeys.length} HTML version(s)`,
        at: ctx.now,
      });
    });

    // Files after the commit: a crash here leaves files without metadata, never the reverse.
    for (const key of versionKeys) await ctx.contentStore.delete(key).catch(() => undefined);

    if (imageKeys.length) {
      const stillUsed = new Set(
        ctx.db
          .select({ key: articleImages.imageKey })
          .from(articleImages)
          .where(inArray(articleImages.imageKey, imageKeys))
          .all()
          .map((r) => r.key)
      );
      for (const key of imageKeys.filter((k) => !stillUsed.has(k))) {
        await ctx.mediaStore.delete(key).catch(() => undefined);
        ctx.db.delete(mediaAssets).where(eq(mediaAssets.key, key)).run();
      }
    }
  }
  return due.length;
}

/** Number of articles that the next purge run would remove (for the trash screen). */
export function countDueForPurge(db: Db, now: Date): number {
  const [{ n }] = db
    .select({ n: sql<number>`count(*)` })
    .from(articles)
    .where(and(eq(articles.status, "deleted"), lt(articles.purgeAfter, now)))
    .all();
  return n;
}

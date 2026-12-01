import "server-only";

import { and, eq, ne } from "drizzle-orm";

import { recordAudit, type AuditActor } from "@/server/audit/audit-log";
import type { ServiceContext } from "@/server/context";
import type { Db } from "@/server/db/client";
import { articles } from "@/server/db/schema";
import { removeFromIndex } from "@/server/search/index-events";

/**
 * US-17 effects on articles when an account is deleted (ASM-01, confirmed
 * 2026-11-30): every article the account owns moves to the holding table;
 * a `published` article is unpublished first, so its URL returns 404.
 * Physical deletion is due `TRASH_RETENTION_DAYS` later (US-25 job).
 *
 * Locking an account changes nothing on its articles, and schedules set by a
 * locked or deleted reviewer still run (ASM-02, confirmed) — so there is no
 * hook for locks at all.
 */
export function moveArticlesOfDeletedAccount(
  tx: Pick<Db, "select" | "update" | "insert" | "delete" | "run">,
  ctx: Pick<ServiceContext, "now" | "ip" | "config">,
  actor: AuditActor,
  ownerId: string
): number {
  const owned = tx
    .select({ id: articles.id, slug: articles.slug, status: articles.status })
    .from(articles)
    .where(and(eq(articles.authorId, ownerId), ne(articles.status, "deleted")))
    .all();

  const purgeAfter = new Date(ctx.now.getTime() + ctx.config.trash.retentionDays * 24 * 60 * 60 * 1000);
  for (const article of owned) {
    const target = { type: "article", id: article.id, label: article.slug };
    if (article.status === "published") {
      recordAudit(tx, { actor, action: "article.unpublish", target, result: "success", note: "owner account deleted", ip: ctx.ip, at: ctx.now });
    }
    removeFromIndex(tx, article.id);
    tx.update(articles)
      .set({ status: "deleted", deletedAt: ctx.now, purgeAfter, updatedAt: ctx.now })
      .where(eq(articles.id, article.id))
      .run();
    recordAudit(tx, {
      actor,
      action: "article.delete",
      target,
      result: "success",
      note: `owner account deleted; previous status ${article.status}`,
      ip: ctx.ip,
      at: ctx.now,
    });
  }
  return owned.length;
}

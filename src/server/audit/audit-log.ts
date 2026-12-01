import "server-only";

import { and, count, desc, eq, or, sql, type SQL } from "drizzle-orm";
import type { AnySQLiteColumn } from "drizzle-orm/sqlite-core";

import type { Db } from "@/server/db/client";
import { auditLog, type AuditLogRow } from "@/server/db/schema";

/**
 * Audit writer (US-14). The only way the application touches `audit_log`:
 * it can append and read, never update or delete (AC-14.09) — and the DB
 * triggers reject UPDATE/DELETE even if someone tries (AC-14.08).
 */

/** Every event type the stories require, grouped as in US-14. */
export const auditActions = {
  account: [
    "account.create",
    "account.update",
    "account.lock",
    "account.unlock",
    "account.delete",
    "account.change_role",
    "account.send_password_reset",
  ],
  plan: ["plan.activate", "plan.renew", "plan.cancel", "plan.expire"],
  article: [
    "article.submit_review",
    "article.approve",
    "article.reject",
    "article.publish",
    "article.schedule",
    "article.cancel_schedule",
    "article.unpublish",
    "article.delete",
    "article.restore",
    "article.purge",
    "article.unlock_window.set",
    "article.unlock_window.update",
    "article.unlock_window.cancel",
  ],
  security: ["auth.login_failed", "auth.login_locked", "auth.permission_denied", "auth.rate_limited"],
  /** Authoring events beyond the 13 required ones (kept for tracing). */
  authoring: [
    "article.create",
    "article.update",
    "article.withdraw",
    "article.revision.create",
    "article.revision.update",
    "article.revision.cancel",
    "media.upload",
  ],
  /** Category management (US-60). */
  category: ["category.create", "category.update", "category.reorder", "category.hide", "category.show", "category.delete"],
  digest: ["digest.subscribe", "digest.unsubscribe"],
  comments: ["comment.post", "comment.delete_own", "comment.report", "comment.hide", "comment.restore", "comment.delete", "comment.close", "comment.reopen"],
  topic: ["topic.create", "topic.rename", "topic.merge", "topic.reorder", "topic.hide", "topic.show", "topic.delete"],
  /** Self-service events (not required by US-14, kept for tracing). */
  selfService: [
    "account.register",
    "account.verify_email",
    "auth.password_changed",
    "auth.password_reset",
    "plan.request",
    "plan.request_withdrawn",
    "account.terms_accepted",
    "account.email_change_requested",
    "account.email_changed",
    "account.self_delete",
  ],
  /** Editor API tokens (US-74). */
  apiToken: ["api_token.issue", "api_token.revoke"],
  /** Points (US-71). */
  points: ["points.signup_bonus", "plan.redeem_points"],
  /** Notifications (US-62). */
  notification: ["notification.plan_reminder", "notification.plan_expired", "notification.failed"],
  system: ["system.seed_admin", "system.job_failed", "system.mail_failed"],
} as const;

export type AuditAction = (typeof auditActions)[keyof typeof auditActions][number];
export type AuditResult = AuditLogRow["result"];

/** Who performed the action. Jobs record `system:<job>`; guests record "anonymous". */
export type AuditActor =
  | { kind: "user"; id: string; label: string }
  | { kind: "anonymous"; label?: string }
  | { kind: "system"; job: string };

export type AuditEntry = {
  actor: AuditActor;
  action: AuditAction;
  target: { type: string; id?: string | null; label?: string | null };
  result: AuditResult;
  note?: string | null;
  ip?: string | null;
  /** Injected clock for tests; defaults to now. */
  at?: Date;
};

function actorColumns(actor: AuditActor) {
  switch (actor.kind) {
    case "user":
      return { actorId: actor.id, actorLabel: actor.label };
    case "anonymous":
      // For failed sign-ins the attempted email goes in the label (AC-14.05).
      return { actorId: null, actorLabel: actor.label ? `anonymous:${actor.label}` : "anonymous" };
    case "system":
      return { actorId: null, actorLabel: `system:${actor.job}` };
  }
}

/** Appends one record. Accepts a transaction handle so audit rows commit with the change they describe. */
export function recordAudit(db: Pick<Db, "insert">, entry: AuditEntry): void {
  db.insert(auditLog)
    .values({
      occurredAt: entry.at ?? new Date(),
      ...actorColumns(entry.actor),
      action: entry.action,
      targetType: entry.target.type,
      targetId: entry.target.id ?? null,
      targetLabel: entry.target.label ?? null,
      result: entry.result,
      note: entry.note ?? null,
      ip: entry.ip ?? null,
    })
    .run();
}

/** Shorthand for the "rejected for insufficient permission" event (AC-14.07). */
export function recordPermissionDenied(
  db: Pick<Db, "insert">,
  entry: Omit<AuditEntry, "action" | "result"> & { attemptedAction: string }
): void {
  recordAudit(db, {
    ...entry,
    action: "auth.permission_denied",
    result: "denied",
    note: entry.note ? `${entry.attemptedAction}: ${entry.note}` : entry.attemptedAction,
  });
}

export type AuditQuery = {
  actorId?: string;
  /** Partial match on the actor label (email, "anonymous", "system:<job>"). */
  actor?: string;
  action?: string;
  result?: AuditResult;
  /** Partial match on target id or label (AC-14.10 search by target). */
  target?: string;
  page?: number;
  pageSize?: number;
};

export type AuditPage = { rows: AuditLogRow[]; total: number; page: number; pageSize: number };

/** Filtered, paginated read of the log, newest first (AC-14.10). Authorization is the caller's job. */
export function listAuditLog(db: Db, query: AuditQuery = {}): AuditPage {
  const page = Math.max(1, Math.floor(query.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Math.floor(query.pageSize ?? 20)));

  const conditions: SQL[] = [];
  if (query.actorId) conditions.push(eq(auditLog.actorId, query.actorId));
  if (query.action) conditions.push(eq(auditLog.action, query.action));
  if (query.result) conditions.push(eq(auditLog.result, query.result));
  const contains = (column: AnySQLiteColumn, term: string) =>
    sql`${column} LIKE ${`%${term.replace(/[%_\\]/g, (c) => `\\${c}`)}%`} ESCAPE '\\'`;
  if (query.actor) conditions.push(contains(auditLog.actorLabel, query.actor));
  if (query.target) {
    const targetMatch = or(contains(auditLog.targetId, query.target), contains(auditLog.targetLabel, query.target));
    if (targetMatch) conditions.push(targetMatch);
  }
  const where = conditions.length ? and(...conditions) : undefined;

  const rows = db
    .select()
    .from(auditLog)
    .where(where)
    .orderBy(desc(auditLog.occurredAt), desc(auditLog.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize)
    .all();
  const [{ total }] = db.select({ total: count() }).from(auditLog).where(where).all();

  return { rows, total, page, pageSize };
}

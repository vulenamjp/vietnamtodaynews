import "server-only";

import { and, eq, gte, isNull, lt, or } from "drizzle-orm";

import { recordAudit } from "@/server/audit/audit-log";
import type { AppConfig } from "@/server/config";
import type { Db } from "@/server/db/client";
import { planNotifications, subscriptions, users } from "@/server/db/schema";
import type { Mailer } from "@/server/mail/mailer";
import { mailTemplates } from "@/server/mail/templates";
import { addDays, daysBetween, jstToday } from "@/server/plans/dates";

/**
 * Plan emails (US-62), run by the job runner on every tick.
 *
 * - Reminder: once per plan period, when RENEWAL_REMINDER_DAYS (default 7)
 *   or fewer days are left (AC-62.01/02/03). A renewal creates a new period
 *   (new expiry date), so it gets its own reminder (AC-62.04).
 * - Expiry notice: once, the day after the paid period ended (ASM-10). Only
 *   plans that ended in the last 3 days are considered, so turning the
 *   feature on does not mail every old member.
 * - Never for cancelled plans, locked or deleted accounts (AC-62.06).
 * - The row is written only after a successful send: a failure is audited and
 *   retried on the next tick (AC-62.08).
 */

const CATCH_UP_DAYS = 3;

const formatDate = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  return `${y}年${m}月${d}日`;
};

type Ctx = { db: Db; now: Date; mailer: Mailer; config: AppConfig };

function alreadySent(db: Pick<Db, "select">, userId: string, kind: "reminder" | "expired", expiresOn: string) {
  return Boolean(
    db
      .select({ u: planNotifications.userId })
      .from(planNotifications)
      .where(and(eq(planNotifications.userId, userId), eq(planNotifications.kind, kind), eq(planNotifications.expiresOn, expiresOn)))
      .get()
  );
}

async function deliver(ctx: Ctx, row: { userId: string; email: string; expiresOn: string }, kind: "reminder" | "expired", mail: Parameters<Mailer["send"]>[0]) {
  try {
    await ctx.mailer.send({ ...mail, category: "notification" });
  } catch (error) {
    recordAudit(ctx.db, {
      actor: { kind: "system", job: "plan-notifications" },
      action: "notification.failed",
      target: { type: "user", id: row.userId, label: row.email },
      result: "denied",
      note: `${kind}: ${error instanceof Error ? error.message : String(error)}`.slice(0, 500),
      at: ctx.now,
    });
    return false;
  }
  ctx.db.transaction((tx) => {
    tx.insert(planNotifications).values({ userId: row.userId, kind, expiresOn: row.expiresOn, sentAt: ctx.now }).onConflictDoNothing().run();
    recordAudit(tx, {
      actor: { kind: "system", job: "plan-notifications" },
      action: kind === "reminder" ? "notification.plan_reminder" : "notification.plan_expired",
      target: { type: "user", id: row.userId, label: row.email },
      result: "success",
      note: `expires_on=${row.expiresOn}`,
      at: ctx.now,
    });
  });
  return true;
}

export async function sendPlanNotifications(ctx: Ctx): Promise<number> {
  const today = jstToday(ctx.now);
  const planUrl = `${ctx.config.appBaseUrl}/account#plan`;
  const renewUrl = `${ctx.config.appBaseUrl}/subscribe`;
  const eligibleUser = and(eq(users.status, "active"), isNull(users.deletedAt), eq(users.role, "member"));
  let sent = 0;

  const active = ctx.db
    .select({ userId: users.id, email: users.email, expiresOn: subscriptions.expiresOn, cycle: subscriptions.cycle })
    .from(subscriptions)
    .innerJoin(users, eq(users.id, subscriptions.userId))
    .where(and(eq(subscriptions.status, "active"), gte(subscriptions.expiresOn, today), eligibleUser))
    .all();
  for (const row of active) {
    const days = daysBetween(today, row.expiresOn);
    if (days > ctx.config.plans.renewalReminderDays || alreadySent(ctx.db, row.userId, "reminder", row.expiresOn)) continue;
    if (await deliver(ctx, row, "reminder", mailTemplates.planReminder(row.email, formatDate(row.expiresOn), days, planUrl))) sent++;
  }

  const ended = ctx.db
    .select({ userId: users.id, email: users.email, expiresOn: subscriptions.expiresOn })
    .from(subscriptions)
    .innerJoin(users, eq(users.id, subscriptions.userId))
    .where(
      and(
        or(eq(subscriptions.status, "expired"), eq(subscriptions.status, "active")),
        lt(subscriptions.expiresOn, today),
        gte(subscriptions.expiresOn, addDays(today, -CATCH_UP_DAYS)),
        eligibleUser
      )
    )
    .all();
  for (const row of ended) {
    if (alreadySent(ctx.db, row.userId, "expired", row.expiresOn)) continue;
    if (await deliver(ctx, row, "expired", mailTemplates.planExpired(row.email, formatDate(row.expiresOn), renewUrl))) sent++;
  }
  return sent;
}

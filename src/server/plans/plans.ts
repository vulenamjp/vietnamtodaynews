import "server-only";

import { randomUUID } from "node:crypto";

import { and, count, desc, eq, isNull, lt, sql, type SQL } from "drizzle-orm";

import { planPrice } from "@/lib/plan-pricing";
import { recordAudit } from "@/server/audit/audit-log";
import { assertCurrentTerms } from "@/server/auth/terms";
import { accountAdminRoles, deny, requireRoles, requireUser, toAuditActor, type Actor } from "@/server/auth/actor";
import type { ServiceContext } from "@/server/context";
import type { Db } from "@/server/db/client";
import { planCycles, planRequests, subscriptions, users, type PlanCycle } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { addCycle, daysBetween, isValidDate, jstToday } from "@/server/plans/dates";

/**
 * Individual plan lifecycle (US-05, US-06, US-16). Premium is a plan attached
 * to an account, never a role. Reading rights are computed from these rows on
 * every request (AC-16.11): a plan whose expiry date has passed counts as
 * expired immediately, even before the expiry job flips its status.
 *
 * Agreed behaviours: a member with a plan in effect cannot file a new request
 * (AC-06.10 — renewals are done by an admin); the activation note is optional
 * (AC-16.13); activating an already-processed request is a 409 with no audit
 * success record (AC-16.10).
 */

export const planStatuses = ["none", "pending", "active", "expired", "cancelled"] as const;
export type PlanStatus = (typeof planStatuses)[number];

export const planStatusLabels: Record<PlanStatus, string> = {
  none: "プランなし",
  pending: "確認待ち",
  active: "有効",
  expired: "期限切れ",
  cancelled: "解約済み",
};

export const planCycleLabels: Record<PlanCycle, string> = { monthly: "月額", yearly: "年額" };

export type PlanView = {
  status: PlanStatus;
  cycle: PlanCycle | null;
  startedOn: string | null;
  expiresOn: string | null;
  cancelledOn: string | null;
  cancelReason: string | null;
  note: string | null;
  pendingRequest: { id: string; cycle: PlanCycle; createdAt: Date } | null;
  /** Days left while the plan is in effect (0 = expires today). */
  daysRemaining: number | null;
  renewalReminder: boolean;
};

export function getPlanView(ctx: Pick<ServiceContext, "db" | "now" | "config">, userId: string): PlanView {
  const today = jstToday(ctx.now);
  const sub = ctx.db.select().from(subscriptions).where(eq(subscriptions.userId, userId)).get();
  const pending = ctx.db
    .select()
    .from(planRequests)
    .where(and(eq(planRequests.userId, userId), eq(planRequests.status, "pending")))
    .get();

  const inEffect = sub?.status === "active" && sub.expiresOn >= today;
  const status: PlanStatus = inEffect
    ? "active"
    : pending
      ? "pending"
      : sub
        ? sub.status === "active"
          ? "expired"
          : sub.status
        : "none";
  const daysRemaining = inEffect ? daysBetween(today, sub.expiresOn) : null;

  return {
    status,
    cycle: sub?.cycle ?? pending?.cycle ?? null,
    startedOn: sub?.startedOn ?? null,
    expiresOn: sub?.expiresOn ?? null,
    cancelledOn: sub?.cancelledOn ?? null,
    cancelReason: sub?.cancelReason ?? null,
    note: sub?.note ?? null,
    pendingRequest: pending ? { id: pending.id, cycle: pending.cycle, createdAt: pending.createdAt } : null,
    daysRemaining,
    renewalReminder: daysRemaining !== null && daysRemaining <= ctx.config.plans.renewalReminderDays,
  };
}

/** SQL for the derived plan status, matching `getPlanView`. Needs the joins from `withPlanJoins`. */
export function planStatusSql(today: string): SQL<PlanStatus> {
  return sql<PlanStatus>`CASE
    WHEN ${subscriptions.status} = 'active' AND ${subscriptions.expiresOn} >= ${today} THEN 'active'
    WHEN ${planRequests.id} IS NOT NULL THEN 'pending'
    WHEN ${subscriptions.status} = 'active' THEN 'expired'
    WHEN ${subscriptions.status} IS NOT NULL THEN ${subscriptions.status}
    ELSE 'none' END`;
}

export const pendingRequestJoin = and(eq(planRequests.userId, users.id), eq(planRequests.status, "pending"));

function parseCycle(value: unknown): PlanCycle {
  if (typeof value !== "string" || !(planCycles as readonly string[]).includes(value)) {
    throw new AppError("validation", "プランの種類が正しくありません。", "invalid_cycle", {
      cycle: "月額または年額を選択してください。",
    });
  }
  return value as PlanCycle;
}

// ---------------------------------------------------------------------------
// Member side (US-05, US-06)
// ---------------------------------------------------------------------------

export function getMyPlan(ctx: ServiceContext, actor: Actor): PlanView {
  const self = requireUser(ctx, actor, "plan.view_own", { type: "plan" });
  return getPlanView(ctx, self.user.id);
}

export function submitPlanRequest(
  ctx: ServiceContext,
  actor: Actor,
  rawCycle: unknown,
  /**
   * The amount the member saw on the final confirmation screen (特商法 第12条の6).
   * A request whose amount no longer matches the current price is refused, so
   * nobody is held to a price they were not shown.
   */
  confirmation?: { shownPriceYen: number }
): { paymentInstructions: string } {
  const self = requireUser(ctx, actor, "plan.request", { type: "plan" });
  // ACCESS_MODE=members: reading is free, so there is nothing to request (the pages redirect away too).
  if (ctx.config.access.mode === "members") throw new AppError("conflict", "現在、有料プランの受付は行っていません。会員の方はすべての記事を無料でお読みいただけます。", "plans_closed");
  // Editorial roles already read everything and do not use this flow (AC-06.11).
  if (self.user.role !== "member") deny(ctx, actor, "plan.request", { type: "user", id: self.user.id, label: self.user.email });
  // A plan request is a new contract: it needs consent to the current terms.
  assertCurrentTerms(self.user);
  const cycle = parseCycle(rawCycle);
  const price = planPrice(cycle);
  if (confirmation && confirmation.shownPriceYen !== price.totalYen) {
    throw new AppError("conflict", "料金が変更されました。最新のお申し込み内容をご確認のうえ、改めてお申し込みください。", "price_changed");
  }

  if (!self.user.emailVerifiedAt) {
    throw new AppError("validation", "プランのお申し込みの前に、メールアドレスの確認を完了してください。", "email_not_verified");
  }
  const view = getPlanView(ctx, self.user.id);
  if (view.status === "active") {
    throw new AppError("conflict", "現在ご利用中のプランがあります。更新については担当者よりご案内します。", "plan_active");
  }
  if (view.pendingRequest) {
    throw new AppError("conflict", "確認待ちのお申し込みがすでにあります。", "request_pending");
  }

  const requestId = randomUUID();
  try {
    ctx.db.transaction((tx) => {
      tx.insert(planRequests).values({ id: requestId, userId: self.user.id, cycle, status: "pending", createdAt: ctx.now }).run();
      recordAudit(tx, {
        actor: toAuditActor(self),
        action: "plan.request",
        target: { type: "plan_request", id: requestId, label: self.user.email },
        result: "success",
        // Evidence of what was confirmed: cycle and the amount on the final screen.
        note: confirmation ? `${cycle}; confirmed ${price.totalYen} JPY` : cycle,
        ip: ctx.ip,
        at: ctx.now,
      });
    });
  } catch (error) {
    // The partial unique index is the last line of defence against double submits (AC-06.07).
    if (String(error).includes("UNIQUE")) throw new AppError("conflict", "確認待ちのお申し込みがすでにあります。", "request_pending");
    throw error;
  }
  return { paymentInstructions: ctx.config.plans.paymentInstructions };
}

/**
 * The member withdraws their own pending request before it is activated
 * (申込みの撤回, shown on the final confirmation screen). Only the pending
 * request is touched; an admin activating it at the same moment wins and the
 * withdrawal is refused, so a paid plan is never silently dropped.
 */
export function withdrawPlanRequest(ctx: ServiceContext, actor: Actor): void {
  const self = requireUser(ctx, actor, "plan.request_withdraw", { type: "plan" });
  const pending = ctx.db
    .select({ id: planRequests.id, cycle: planRequests.cycle })
    .from(planRequests)
    .where(and(eq(planRequests.userId, self.user.id), eq(planRequests.status, "pending")))
    .get();
  if (!pending) {
    throw new AppError("conflict", "取り消せるお申し込みはありません。すでにプランが有効化されている可能性があります。", "no_pending_request");
  }
  ctx.db.transaction((tx) => {
    const changed = tx
      .update(planRequests)
      .set({ status: "withdrawn", processedAt: ctx.now, processedBy: self.user.id })
      .where(and(eq(planRequests.id, pending.id), eq(planRequests.status, "pending")))
      .run().changes;
    if (changed !== 1) {
      throw new AppError("conflict", "取り消せるお申し込みはありません。すでにプランが有効化されている可能性があります。", "no_pending_request");
    }
    recordAudit(tx, {
      actor: toAuditActor(self),
      action: "plan.request_withdrawn",
      target: { type: "plan_request", id: pending.id, label: self.user.email },
      result: "success",
      note: `${pending.cycle}; by the member`,
      ip: ctx.ip,
      at: ctx.now,
    });
  });
}

// ---------------------------------------------------------------------------
// Admin side (US-16)
// ---------------------------------------------------------------------------

export type PlanListQuery = { status?: PlanStatus; cycle?: PlanCycle; page?: number };

export type PlanListRow = {
  userId: string;
  email: string;
  displayName: string | null;
  status: PlanStatus;
  cycle: PlanCycle | null;
  startedOn: string | null;
  expiresOn: string | null;
  requestId: string | null;
  requestedAt: Date | null;
};

/** Plan processing list: every member with a request or a plan, filterable by status and cycle (AC-16.01). */
export function listPlans(ctx: ServiceContext, actor: Actor, query: PlanListQuery = {}) {
  requireRoles(ctx, actor, accountAdminRoles, "plan.list", { type: "plan" });
  const today = jstToday(ctx.now);
  const status = planStatusSql(today);
  // Pending → the requested cycle; otherwise the plan's own cycle.
  const cycle = sql<PlanCycle | null>`CASE WHEN ${status} = 'pending' THEN ${planRequests.cycle} ELSE ${subscriptions.cycle} END`;

  const conditions: SQL[] = [
    eq(users.role, "member"),
    isNull(users.deletedAt),
    sql`(${subscriptions.userId} IS NOT NULL OR ${planRequests.id} IS NOT NULL)`,
  ];
  if (query.status) conditions.push(sql`${status} = ${query.status}`);
  if (query.cycle) conditions.push(sql`${cycle} = ${query.cycle}`);

  const pageSize = ctx.config.admin.userListPageSize;
  const page = Math.max(1, Math.floor(query.page ?? 1));
  const base = ctx.db
    .select({
      userId: users.id,
      email: users.email,
      displayName: users.displayName,
      status,
      cycle,
      startedOn: subscriptions.startedOn,
      expiresOn: subscriptions.expiresOn,
      requestId: planRequests.id,
      requestedAt: planRequests.createdAt,
    })
    .from(users)
    .leftJoin(subscriptions, eq(subscriptions.userId, users.id))
    .leftJoin(planRequests, pendingRequestJoin)
    .where(and(...conditions));

  const rows: PlanListRow[] = base
    .orderBy(desc(planRequests.createdAt), users.email)
    .limit(pageSize)
    .offset((page - 1) * pageSize)
    .all();
  const [{ total }] = ctx.db
    .select({ total: count() })
    .from(users)
    .leftJoin(subscriptions, eq(subscriptions.userId, users.id))
    .leftJoin(planRequests, pendingRequestJoin)
    .where(and(...conditions))
    .all();

  return { rows, total, page, pageSize };
}

function loadMember(db: Pick<Db, "select">, userId: string) {
  const member = db.select().from(users).where(eq(users.id, userId)).get();
  if (!member || member.deletedAt) throw new AppError("not_found", "アカウントが見つかりません。");
  return member;
}

export function activatePlan(
  ctx: ServiceContext,
  actor: Actor,
  requestId: string,
  input: { cycle: unknown; startOn?: string; note?: string }
): PlanView {
  const admin = requireRoles(ctx, actor, accountAdminRoles, "plan.activate", { type: "plan_request", id: requestId });
  const cycle = parseCycle(input.cycle);
  const startOn = input.startOn?.trim() || jstToday(ctx.now);
  if (!isValidDate(startOn)) {
    throw new AppError("validation", "開始日が正しくありません。", "invalid_date", { startOn: "YYYY-MM-DD 形式で入力してください。" });
  }
  const expiresOn = addCycle(startOn, cycle);
  const note = input.note?.trim() || null;

  const userId = ctx.db.transaction((tx) => {
    const request = tx.select().from(planRequests).where(eq(planRequests.id, requestId)).get();
    if (!request) throw new AppError("not_found", "お申し込みが見つかりません。");
    // Claim the request atomically: a second activation finds nothing to claim (AC-16.10).
    const claimed = tx
      .update(planRequests)
      .set({ status: "activated", processedAt: ctx.now, processedBy: admin.user.id })
      .where(and(eq(planRequests.id, requestId), eq(planRequests.status, "pending")))
      .returning({ userId: planRequests.userId })
      .all();
    if (claimed.length !== 1) throw new AppError("conflict", "このお申し込みはすでに処理されています。", "already_processed");

    const member = loadMember(tx, request.userId);
    const values = {
      cycle,
      status: "active" as const,
      startedOn: startOn,
      expiresOn,
      cancelledOn: null,
      cancelReason: null,
      note,
      updatedAt: ctx.now,
      updatedBy: admin.user.id,
    };
    tx.insert(subscriptions)
      .values({ userId: member.id, ...values })
      .onConflictDoUpdate({ target: subscriptions.userId, set: values })
      .run();
    recordAudit(tx, {
      actor: toAuditActor(admin),
      action: "plan.activate",
      target: { type: "plan", id: member.id, label: member.email },
      result: "success",
      note: [`${cycle} ${startOn}→${expiresOn}`, note].filter(Boolean).join(" / "),
      ip: ctx.ip,
      at: ctx.now,
    });
    return member.id;
  });
  return getPlanView(ctx, userId);
}

/**
 * Renewal (AC-16.05/06): a plan still in effect gets one more cycle from its
 * current expiry date; an expired or cancelled plan restarts from today.
 */
export function renewPlan(ctx: ServiceContext, actor: Actor, userId: string, input: { cycle: unknown; note?: string }): PlanView {
  const admin = requireRoles(ctx, actor, accountAdminRoles, "plan.renew", { type: "plan", id: userId });
  const cycle = parseCycle(input.cycle);
  const note = input.note?.trim() || null;
  const today = jstToday(ctx.now);

  ctx.db.transaction((tx) => {
    const member = loadMember(tx, userId);
    const sub = tx.select().from(subscriptions).where(eq(subscriptions.userId, userId)).get();
    if (!sub) throw new AppError("conflict", "更新できるプランがありません。お申し込みから有効化してください。", "no_plan");

    const inEffect = sub.status === "active" && sub.expiresOn >= today;
    const startedOn = inEffect ? sub.startedOn : today;
    const expiresOn = addCycle(inEffect ? sub.expiresOn : today, cycle);

    tx.update(subscriptions)
      .set({
        cycle,
        status: "active",
        startedOn,
        expiresOn,
        cancelledOn: null,
        cancelReason: null,
        note: note ?? sub.note,
        updatedAt: ctx.now,
        updatedBy: admin.user.id,
      })
      .where(eq(subscriptions.userId, userId))
      .run();
    // A renewal also settles any pending request of the member.
    tx.update(planRequests)
      .set({ status: "activated", processedAt: ctx.now, processedBy: admin.user.id })
      .where(and(eq(planRequests.userId, userId), eq(planRequests.status, "pending")))
      .run();
    recordAudit(tx, {
      actor: toAuditActor(admin),
      action: "plan.renew",
      target: { type: "plan", id: member.id, label: member.email },
      result: "success",
      note: [`${cycle} ${startedOn}→${expiresOn}`, note].filter(Boolean).join(" / "),
      ip: ctx.ip,
      at: ctx.now,
    });
  });
  return getPlanView(ctx, userId);
}

export function cancelPlan(ctx: ServiceContext, actor: Actor, userId: string, input: { reason: string }): PlanView {
  const admin = requireRoles(ctx, actor, accountAdminRoles, "plan.cancel", { type: "plan", id: userId });
  const reason = input.reason?.trim() ?? "";
  if (!reason) {
    throw new AppError("validation", "解約理由を入力してください。", "reason_required", { reason: "解約理由は必須です。" });
  }
  const today = jstToday(ctx.now);

  ctx.db.transaction((tx) => {
    const member = loadMember(tx, userId);
    const sub = tx.select().from(subscriptions).where(eq(subscriptions.userId, userId)).get();
    if (!sub || sub.status !== "active" || sub.expiresOn < today) {
      throw new AppError("conflict", "有効なプランがないため解約できません。", "not_active");
    }
    tx.update(subscriptions)
      .set({ status: "cancelled", cancelledOn: today, cancelReason: reason, updatedAt: ctx.now, updatedBy: admin.user.id })
      .where(eq(subscriptions.userId, userId))
      .run();
    recordAudit(tx, {
      actor: toAuditActor(admin),
      action: "plan.cancel",
      target: { type: "plan", id: member.id, label: member.email },
      result: "success",
      note: reason,
      ip: ctx.ip,
      at: ctx.now,
    });
  });
  return getPlanView(ctx, userId);
}

/**
 * Expiry job (AC-16.09): flips plans whose expiry date is before today (JST)
 * to `expired`, one audit record each with the system as actor.
 */
export function expirePlans(ctx: Pick<ServiceContext, "db" | "now">): number {
  const today = jstToday(ctx.now);
  return ctx.db.transaction((tx) => {
    const due = tx
      .select({ userId: subscriptions.userId, email: users.email, expiresOn: subscriptions.expiresOn })
      .from(subscriptions)
      .innerJoin(users, eq(users.id, subscriptions.userId))
      .where(and(eq(subscriptions.status, "active"), lt(subscriptions.expiresOn, today)))
      .all();
    for (const row of due) {
      tx.update(subscriptions)
        .set({ status: "expired", updatedAt: ctx.now, updatedBy: null })
        .where(and(eq(subscriptions.userId, row.userId), eq(subscriptions.status, "active")))
        .run();
      recordAudit(tx, {
        actor: { kind: "system", job: "plan-expiry" },
        action: "plan.expire",
        target: { type: "plan", id: row.userId, label: row.email },
        result: "success",
        note: `expires_on=${row.expiresOn}`,
        at: ctx.now,
      });
    }
    return due.length;
  });
}

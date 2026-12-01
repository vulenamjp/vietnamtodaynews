import "server-only";

import { createHash, randomUUID } from "node:crypto";

import { and, count, desc, eq, gte, inArray, sql } from "drizzle-orm";

import { recordAudit } from "@/server/audit/audit-log";
import { deny, requireUser, toAuditActor, type Actor } from "@/server/auth/actor";
import { canonicalEmail, isDisposableEmail } from "@/server/auth/email-identity";
import { assertCurrentTerms } from "@/server/auth/terms";
import type { ServiceContext } from "@/server/context";
import type { Db } from "@/server/db/client";
import { auditLog, pointsLedger, signupBonusClaims, subscriptions, users, type User } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { addCycle, jstToday } from "@/server/plans/dates";

/**
 * Sign-up bonus points, redeemable for premium (US-71).
 *
 * - Accounts that register during the campaign are marked
 *   (`users.signup_bonus_points`). The bonus is credited when the member
 *   verifies their email (AC-71.01), only while the campaign is still on
 *   (ASM-18), and once per address ever (AC-71.02).
 * - Abuse rules: "once per address" means once per mailbox — `name+tag@` and
 *   Gmail dot variants count as the same address; throwaway-mailbox domains
 *   get no bonus; and at most POINTS_BONUS_MAX_PER_IP_PER_DAY bonuses are
 *   credited per client IP per 24 hours. A refused bonus still verifies the
 *   address; the refusal is in the audit log.
 * - POINTS_PER_PREMIUM_MONTH points buy one month of premium, activated at
 *   once with the same date rule as an admin renewal (AC-71.06/07).
 * - Every change goes through the ledger; the balance never goes below 0,
 *   because the deduction is one conditional UPDATE (AC-71.09).
 */

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export const pointsReasonLabels = { signup_bonus: "新規登録特典", redeem_premium: "有料会員1か月分と交換" } as const;

/** One-way hash of the mailbox behind an address (AC-71.02, ASM-17): `+tag` and Gmail dots are ignored. */
export const emailHash = (email: string) => createHash("sha256").update(`vtn-signup-bonus:${canonicalEmail(email)}`).digest("hex");
/** The hash as first stored (lower-cased address only); still checked so earlier claims keep counting. */
const legacyEmailHash = (email: string) => createHash("sha256").update(`vtn-signup-bonus:${email.trim().toLowerCase()}`).digest("hex");

const DAY = 24 * 60 * 60 * 1000;

/**
 * Called inside the email-verification transaction. Credits the promised
 * bonus unless this address already received one. Returns the points credited.
 */
export function creditSignupBonus(tx: Tx, ctx: Pick<ServiceContext, "now" | "ip" | "config">, user: User): number {
  const promised = user.signupBonusPoints ?? 0;
  if (promised <= 0 || user.role !== "member" || user.deletedAt) return 0;
  // Already credited to this account (a second verification, e.g. after an email change).
  if (tx.select({ id: pointsLedger.id }).from(pointsLedger).where(and(eq(pointsLedger.userId, user.id), eq(pointsLedger.reason, "signup_bonus"))).get()) return 0;

  const audit = (result: "success" | "denied", note: string) =>
    recordAudit(tx, {
      actor: { kind: "user", id: user.id, label: user.email },
      action: "points.signup_bonus",
      target: { type: "user", id: user.id, label: user.email },
      result,
      note,
      ip: ctx.ip,
      at: ctx.now,
    });

  // ASM-18 (confirmed): once the campaign has ended, a later verification earns nothing.
  if (ctx.config.points.signupBonus <= 0) {
    audit("denied", "campaign ended before email verification");
    return 0;
  }

  if (isDisposableEmail(user.email)) {
    audit("denied", "disposable email domain");
    return 0;
  }
  if (tx.select({ hash: signupBonusClaims.emailHash }).from(signupBonusClaims).where(inArray(signupBonusClaims.emailHash, [emailHash(user.email), legacyEmailHash(user.email)])).get()) {
    audit("denied", "already claimed for this address");
    return 0;
  }
  if (ctx.ip) {
    const since = new Date(ctx.now.getTime() - DAY);
    const [{ n }] = tx
      .select({ n: count() })
      .from(auditLog)
      .where(and(eq(auditLog.action, "points.signup_bonus"), eq(auditLog.result, "success"), eq(auditLog.ip, ctx.ip), gte(auditLog.occurredAt, since)))
      .all();
    if (n >= ctx.config.points.bonusMaxPerIpPerDay) {
      audit("denied", "too many bonuses from this IP today");
      return 0;
    }
  }

  const claimed = tx
    .insert(signupBonusClaims)
    .values({ emailHash: emailHash(user.email), userId: user.id, claimedAt: ctx.now })
    .onConflictDoNothing()
    .returning({ emailHash: signupBonusClaims.emailHash })
    .all();
  if (!claimed.length) {
    audit("denied", "already claimed for this address");
    return 0;
  }

  const [{ balance }] = tx
    .update(users)
    .set({ pointsBalance: sql`${users.pointsBalance} + ${promised}`, updatedAt: ctx.now })
    .where(eq(users.id, user.id))
    .returning({ balance: users.pointsBalance })
    .all();
  tx.insert(pointsLedger).values({ id: randomUUID(), userId: user.id, delta: promised, balanceAfter: balance, reason: "signup_bonus", createdAt: ctx.now }).run();
  audit("success", `+${promised} points`);
  return promised;
}

export type PointsView = {
  balance: number;
  perMonth: number;
  history: { at: Date; reason: keyof typeof pointsReasonLabels; delta: number; balanceAfter: number; note: string | null }[];
};

export function getPointsView(ctx: Pick<ServiceContext, "db" | "config">, userId: string): PointsView {
  const user = ctx.db.select({ balance: users.pointsBalance }).from(users).where(eq(users.id, userId)).get();
  const history = ctx.db
    .select({ at: pointsLedger.createdAt, reason: pointsLedger.reason, delta: pointsLedger.delta, balanceAfter: pointsLedger.balanceAfter, note: pointsLedger.note })
    .from(pointsLedger)
    .where(eq(pointsLedger.userId, userId))
    // rowid breaks ties between movements in the same millisecond (insertion order).
    .orderBy(desc(pointsLedger.createdAt), desc(sql`rowid`))
    .limit(20)
    .all();
  return { balance: user?.balance ?? 0, perMonth: ctx.config.points.perPremiumMonth, history };
}

/** What one redemption would give right now: the period and the balance after it (AC-71.08). */
export type RedemptionQuote = { cost: number; balance: number; balanceAfter: number; startedOn: string; expiresOn: string; extends: boolean };

function quote(db: Pick<Db, "select">, ctx: Pick<ServiceContext, "now" | "config">, userId: string): RedemptionQuote {
  const today = jstToday(ctx.now);
  const balance = db.select({ balance: users.pointsBalance }).from(users).where(eq(users.id, userId)).get()?.balance ?? 0;
  const sub = db.select().from(subscriptions).where(eq(subscriptions.userId, userId)).get();
  // Same rule as an admin renewal (AC-16.05/06): extend a plan in effect, otherwise start today.
  const inEffect = !!sub && sub.status === "active" && sub.expiresOn >= today;
  const cost = ctx.config.points.perPremiumMonth;
  return {
    cost,
    balance,
    balanceAfter: balance - cost,
    startedOn: inEffect ? sub.startedOn : today,
    expiresOn: addCycle(inEffect ? sub.expiresOn : today, "monthly"),
    extends: inEffect,
  };
}

export function getRedemptionQuote(ctx: ServiceContext, userId: string): RedemptionQuote {
  return quote(ctx.db, ctx, userId);
}

function requireRedeemer(ctx: ServiceContext, actor: Actor) {
  const self = requireUser(ctx, actor, "plan.redeem_points", { type: "plan" });
  if (self.user.role !== "member") deny(ctx, actor, "plan.redeem_points", { type: "plan", id: self.user.id, label: self.user.email });
  if (!self.user.emailVerifiedAt) {
    throw new AppError("validation", "ポイントのご利用には、メールアドレスの確認が必要です。", "email_not_verified");
  }
  assertCurrentTerms(self.user);
  return self;
}

/**
 * Exchanges POINTS_PER_PREMIUM_MONTH points for one month of premium
 * (AC-71.06…11). `confirmed` is what the confirmation step showed; if the
 * period or the balance changed since, nothing happens (AC-71.08).
 */
export function redeemPointsForPremium(ctx: ServiceContext, actor: Actor, confirmed: { expiresOn: string; cost: number }): RedemptionQuote {
  const self = requireRedeemer(ctx, actor);
  const userId = self.user.id;

  return ctx.db.transaction((tx) => {
    const now = quote(tx, ctx, userId);
    if (now.expiresOn !== confirmed.expiresOn || now.cost !== Number(confirmed.cost)) {
      throw new AppError("conflict", "ご利用状況が変わりました。内容をご確認のうえ、もう一度お手続きください。", "points_changed");
    }
    // One conditional UPDATE: two concurrent submissions can never take the balance below 0 (AC-71.09).
    const spent = tx
      .update(users)
      .set({ pointsBalance: sql`${users.pointsBalance} - ${now.cost}`, updatedAt: ctx.now })
      .where(and(eq(users.id, userId), gte(users.pointsBalance, now.cost)))
      .returning({ balance: users.pointsBalance })
      .all();
    if (!spent.length) {
      throw new AppError("conflict", `ポイントが足りません（必要：${now.cost}ポイント）。`, "insufficient_points");
    }

    const sub = tx.select().from(subscriptions).where(eq(subscriptions.userId, userId)).get();
    const values = {
      cycle: sub?.cycle ?? ("monthly" as const),
      status: "active" as const,
      startedOn: now.startedOn,
      expiresOn: now.expiresOn,
      cancelledOn: null,
      cancelReason: null,
      note: sub?.note ?? null,
      updatedAt: ctx.now,
      updatedBy: userId,
    };
    tx.insert(subscriptions).values({ userId, ...values }).onConflictDoUpdate({ target: subscriptions.userId, set: values }).run();
    // A pending bank-transfer request is deliberately left for the admin (AC-71.11).

    const period = `${now.startedOn}→${now.expiresOn}`;
    tx.insert(pointsLedger)
      .values({ id: randomUUID(), userId, delta: -now.cost, balanceAfter: spent[0].balance, reason: "redeem_premium", note: period, createdAt: ctx.now })
      .run();
    recordAudit(tx, {
      actor: toAuditActor(self),
      action: "plan.redeem_points",
      target: { type: "plan", id: userId, label: self.user.email },
      result: "success",
      note: `-${now.cost} points; monthly ${period}`,
      ip: ctx.ip,
      at: ctx.now,
    });
    return { ...now, balance: spent[0].balance + now.cost, balanceAfter: spent[0].balance };
  });
}

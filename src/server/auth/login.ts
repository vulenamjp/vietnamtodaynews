import "server-only";

import { eq } from "drizzle-orm";

import { recordAudit } from "@/server/audit/audit-log";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { createSession, type IssuedSession } from "@/server/auth/sessions";
import type { ServiceContext } from "@/server/context";
import { loginThrottle, users, type User } from "@/server/db/schema";

/**
 * Sign-in (US-01).
 *
 * Agreed behaviours (recorded for the test cases):
 * - "5 failures in 15 minutes" is a fixed window that opens at the first
 *   failure (AC-01.15). The 5th failure locks sign-in for 15 minutes.
 * - A successful sign-in and the end of a lock both reset the counter (AC-01.05, AC-01.08).
 * - Attempts during a lock are rejected without extending it (AC-01.07).
 * - Per-IP throttling counts failures from one IP across all accounts (AC-01.09);
 *   its threshold is configuration (LOGIN_IP_MAX_FAILURES).
 * - Wrong password and unknown email return the same message, and an unknown
 *   email still runs a password hash so timing does not reveal it (AC-01.04).
 */

export const loginMessages = {
  invalid: "メールアドレスまたはパスワードが正しくありません。",
  temporarilyLocked: (minutes: number) =>
    `ログインに続けて失敗したため、一時的にログインを制限しています。${minutes}分ほど時間をおいてから、もう一度お試しください。`,
  accountLocked: "このアカウントは現在ご利用いただけません。お手数ですがサポートまでお問い合わせください。",
  rateLimited: "短時間に多くのログイン試行がありました。しばらく時間をおいてから、もう一度お試しください。",
} as const;

export type LoginInput = { email: string; password: string; remember: boolean };

export type LoginResult =
  | { ok: true; user: User; session: IssuedSession }
  | { ok: false; reason: "invalid" | "temporarily_locked" | "account_locked" | "rate_limited"; message: string };

let dummyHash: Promise<string> | undefined;
const timingDummy = () => (dummyHash ??= hashPassword("timing-equaliser-not-a-real-password"));

export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function login(ctx: ServiceContext, input: LoginInput): Promise<LoginResult> {
  const email = normaliseEmail(input.email);
  const { auth } = ctx.config;
  const target = { type: "user", label: email };
  const anonymousActor = { kind: "anonymous", label: email } as const;

  // 1) Per-IP throttle, before touching any account.
  const ipKey = `ip:${ctx.ip ?? "unknown"}`;
  if (ipFailures(ctx, ipKey) >= auth.ipMaxFailures) {
    recordAudit(ctx.db, { actor: anonymousActor, action: "auth.rate_limited", target, result: "denied", ip: ctx.ip, at: ctx.now });
    return { ok: false, reason: "rate_limited", message: loginMessages.rateLimited };
  }

  const user = ctx.db.select().from(users).where(eq(users.email, email)).get();
  const fail = (reason: "invalid", note: string, targetUser?: User): LoginResult => {
    recordIpFailure(ctx, ipKey);
    recordAudit(ctx.db, {
      actor: anonymousActor,
      action: "auth.login_failed",
      target: targetUser ? { type: "user", id: targetUser.id, label: targetUser.email } : target,
      result: "denied",
      note,
      ip: ctx.ip,
      at: ctx.now,
    });
    return { ok: false, reason, message: loginMessages.invalid };
  };

  // 2) Unknown (or deleted) account: same answer, same cost.
  if (!user || user.deletedAt) {
    await verifyPassword(input.password, await timingDummy());
    return fail("invalid", "unknown_email");
  }

  const userTarget = { type: "user", id: user.id, label: user.email };

  // 3) Administratively locked: reject whatever the password (AC-01.12).
  if (user.status === "locked") {
    await verifyPassword(input.password, user.passwordHash);
    recordAudit(ctx.db, { actor: anonymousActor, action: "auth.login_failed", target: userTarget, result: "denied", note: "account_locked", ip: ctx.ip, at: ctx.now });
    return { ok: false, reason: "account_locked", message: loginMessages.accountLocked };
  }

  // 4) Temporary sign-in lock: reject even a correct password, do not extend (AC-01.07).
  if (user.loginLockedUntil && user.loginLockedUntil > ctx.now) {
    recordAudit(ctx.db, { actor: anonymousActor, action: "auth.login_failed", target: userTarget, result: "denied", note: "temporarily_locked", ip: ctx.ip, at: ctx.now });
    return { ok: false, reason: "temporarily_locked", message: loginMessages.temporarilyLocked(minutesLeft(user.loginLockedUntil, ctx.now)) };
  }

  // 5) Password check.
  if (!(await verifyPassword(input.password, user.passwordHash))) {
    const result = fail("invalid", "wrong_password", user);
    const windowMs = auth.lockMinutes * 60 * 1000;
    const windowOpen = user.failedLoginWindowStart && ctx.now.getTime() - user.failedLoginWindowStart.getTime() < windowMs;
    const count = windowOpen ? user.failedLoginCount + 1 : 1;

    if (count >= auth.maxFailedAttempts) {
      const lockedUntil = new Date(ctx.now.getTime() + auth.lockMinutes * 60 * 1000);
      ctx.db
        .update(users)
        .set({ loginLockedUntil: lockedUntil, failedLoginCount: 0, failedLoginWindowStart: null })
        .where(eq(users.id, user.id))
        .run();
      recordAudit(ctx.db, { actor: anonymousActor, action: "auth.login_locked", target: userTarget, result: "denied", note: `locked_until=${lockedUntil.toISOString()}`, ip: ctx.ip, at: ctx.now });
      return { ok: false, reason: "temporarily_locked", message: loginMessages.temporarilyLocked(auth.lockMinutes) };
    }

    ctx.db
      .update(users)
      .set({ failedLoginCount: count, failedLoginWindowStart: windowOpen ? user.failedLoginWindowStart : ctx.now })
      .where(eq(users.id, user.id))
      .run();
    return result;
  }

  // 6) Success: reset counters, open a session. No second factor (AC-01.14).
  ctx.db
    .update(users)
    .set({ failedLoginCount: 0, failedLoginWindowStart: null, loginLockedUntil: null, lastLoginAt: ctx.now })
    .where(eq(users.id, user.id))
    .run();
  const session = createSession(ctx, user.id, input.remember);
  return { ok: true, user, session };
}

function minutesLeft(until: Date, now: Date) {
  return Math.max(1, Math.ceil((until.getTime() - now.getTime()) / 60000));
}

function ipFailures(ctx: ServiceContext, key: string): number {
  const row = ctx.db.select().from(loginThrottle).where(eq(loginThrottle.key, key)).get();
  if (!row) return 0;
  const windowMs = ctx.config.auth.ipWindowMinutes * 60 * 1000;
  return ctx.now.getTime() - row.windowStart.getTime() < windowMs ? row.failures : 0;
}

function recordIpFailure(ctx: ServiceContext, key: string) {
  const windowMs = ctx.config.auth.ipWindowMinutes * 60 * 1000;
  const row = ctx.db.select().from(loginThrottle).where(eq(loginThrottle.key, key)).get();
  if (!row || ctx.now.getTime() - row.windowStart.getTime() >= windowMs) {
    ctx.db
      .insert(loginThrottle)
      .values({ key, windowStart: ctx.now, failures: 1 })
      .onConflictDoUpdate({ target: loginThrottle.key, set: { windowStart: ctx.now, failures: 1 } })
      .run();
  } else {
    ctx.db.update(loginThrottle).set({ failures: row.failures + 1 }).where(eq(loginThrottle.key, key)).run();
  }
}

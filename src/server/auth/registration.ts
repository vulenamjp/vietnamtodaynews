import "server-only";

import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { z } from "zod";

import { TERMS_VERSION } from "@/content/legal/company";
import { recordAudit } from "@/server/audit/audit-log";
import type { Actor } from "@/server/auth/actor";
import { consumeEmailLink, issueEmailLink } from "@/server/auth/email-links";
import { canonicalEmail } from "@/server/auth/email-identity";
import { normaliseEmail } from "@/server/auth/login";
import { hashPassword } from "@/server/auth/password";
import { passwordProblem } from "@/server/auth/password-policy";
import type { ServiceContext } from "@/server/context";
import { users } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { mailTemplates } from "@/server/mail/templates";
import { creditSignupBonus } from "@/server/points/points";
import { hitRateLimit } from "@/server/rate-limit";

/**
 * Self-registration (US-03).
 *
 * - The new account is always a `member` with no plan; any role in the
 *   request is ignored (AC-03.10).
 * - The response is identical whether or not the email already exists; the
 *   existing owner gets a notice by mail instead (AC-03.05, AC-03.06).
 * - A signed-in user cannot register another account in the same session (AC-03.08, agreed: blocked).
 * - Unverified accounts can sign in but cannot request a plan (AC-03.02).
 * - Abuse limits: REGISTER_IP_MAX_PER_HOUR attempts per client IP (a visible
 *   429), and REGISTER_EMAIL_MAX_PER_DAY per mailbox (canonical address).
 *   Past the mailbox limit the usual answer comes back but nothing is sent,
 *   so the limit neither reveals whether the address exists nor lets anyone
 *   flood an inbox with notices.
 */

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

export const registerRateLimitedMessage = "短時間に多くの登録手続きが行われました。しばらく時間をおいてから、もう一度お試しください。";

export const registrationReceivedMessage =
  "ご登録のお手続きを受け付けました。ご入力のメールアドレスに確認メールをお送りしましたので、メール内のリンクから登録を完了してください。";

const emailSchema = z.email();

export type RegisterInput = {
  email: string;
  password: string;
  displayName?: string;
  /** The 利用規約・個人情報保護方針 checkbox; must be true. */
  acceptTerms: boolean;
};

export async function register(ctx: ServiceContext, actor: Actor, input: RegisterInput): Promise<{ message: string }> {
  if (actor.kind === "user") {
    throw new AppError("conflict", "ログイン中は新しいアカウントを登録できません。ログアウトしてからお手続きください。", "already_signed_in");
  }

  // Without a client IP (scripts, tests) only the per-mailbox limit applies.
  if (ctx.ip && !hitRateLimit(ctx.db, `register:ip:${ctx.ip}`, ctx.config.auth.registerIpMaxPerHour, HOUR, ctx.now).allowed) {
    recordAudit(ctx.db, { actor: { kind: "anonymous", label: "anonymous" }, action: "account.register", target: { type: "user" }, result: "denied", note: "rate limited (ip)", ip: ctx.ip, at: ctx.now });
    throw new AppError("rate_limited", registerRateLimitedMessage, "register_rate_limited");
  }

  // All field checks run before the duplicate-email branch, so the answer never reveals whether an address exists.
  const fields: Record<string, string> = {};
  const email = normaliseEmail(input.email);
  if (!emailSchema.safeParse(email).success) fields.email = "メールアドレスの形式が正しくありません。";
  const problem = passwordProblem(ctx.config, input.password);
  if (problem) fields.password = problem;
  if (input.acceptTerms !== true) fields.acceptTerms = "利用規約と個人情報保護方針への同意が必要です。";
  if (Object.keys(fields).length) {
    const reason = fields.email ? "invalid_email" : fields.password ? "weak_password" : "terms_not_accepted";
    throw new AppError("validation", "入力内容を確認してください。", reason, fields);
  }

  if (!hitRateLimit(ctx.db, `register:email:${canonicalEmail(email)}`, ctx.config.auth.registerEmailMaxPerDay, DAY, ctx.now).allowed) {
    recordAudit(ctx.db, { actor: { kind: "anonymous", label: email }, action: "account.register", target: { type: "user", label: email }, result: "denied", note: "rate limited (mailbox)", ip: ctx.ip, at: ctx.now });
    return { message: registrationReceivedMessage };
  }

  const existing = ctx.db.select().from(users).where(eq(users.email, email)).get();
  if (existing) {
    const base = ctx.config.appBaseUrl;
    ctx.mailer.send(mailTemplates.duplicateRegistration(email, `${base}/login`, `${base}/forgot-password`));
    return { message: registrationReceivedMessage };
  }

  const passwordHash = await hashPassword(input.password);
  const userId = randomUUID();
  ctx.db.transaction((tx) => {
    tx.insert(users)
      .values({
        id: userId,
        email,
        displayName: input.displayName?.trim() || null,
        passwordHash,
        role: "member",
        status: "active",
        createdAt: ctx.now,
        termsAcceptedAt: ctx.now,
        termsVersion: TERMS_VERSION,
        // Marks a campaign registration; credited on email verification while the campaign is on (US-71, ASM-18).
        signupBonusPoints: ctx.config.points.signupBonus > 0 ? ctx.config.points.signupBonus : null,
      })
      .run();
    recordAudit(tx, {
      actor: { kind: "anonymous", label: email },
      action: "account.register",
      target: { type: "user", id: userId, label: email },
      result: "success",
      // Evidence of consent: which version, when (the entry's time) and from where (ip).
      note: `accepted terms ${TERMS_VERSION}`,
      ip: ctx.ip,
      at: ctx.now,
    });
  });

  sendVerificationEmail(ctx, userId, email);
  return { message: registrationReceivedMessage };
}

export function sendVerificationEmail(ctx: ServiceContext, userId: string, email: string) {
  const hours = ctx.config.auth.emailVerifyLinkHours;
  const { url } = issueEmailLink(ctx, userId, "verify_email", hours * 60 * 60 * 1000, "/verify-email");
  ctx.mailer.send(mailTemplates.verifyEmail(email, url, hours));
}

export function verifyEmail(ctx: ServiceContext, token: string): { email: string; bonusPoints: number } {
  return consumeEmailLink(ctx, token, "verify_email", (tx, user) => {
    tx.update(users).set({ emailVerifiedAt: ctx.now, updatedAt: ctx.now }).where(eq(users.id, user.id)).run();
    recordAudit(tx, {
      actor: { kind: "user", id: user.id, label: user.email },
      action: "account.verify_email",
      target: { type: "user", id: user.id, label: user.email },
      result: "success",
      ip: ctx.ip,
      at: ctx.now,
    });
    return { email: user.email, bonusPoints: creditSignupBonus(tx, ctx, user) };
  });
}

/** Re-sends the verification link to the signed-in, not-yet-verified user. */
export function resendVerification(ctx: ServiceContext, actor: Actor): void {
  if (actor.kind !== "user") throw new AppError("unauthenticated", "ログインが必要です。");
  if (actor.user.emailVerifiedAt) return;
  if (!hitRateLimit(ctx.db, `verify-resend:user:${actor.user.id}`, ctx.config.auth.verifyResendMaxPerDay, DAY, ctx.now).allowed) {
    throw new AppError("rate_limited", "確認メールの再送回数の上限に達しました。届いているメールのリンクをご利用いただくか、明日以降にもう一度お試しください。", "verify_resend_rate_limited");
  }
  sendVerificationEmail(ctx, actor.user.id, actor.user.email);
}

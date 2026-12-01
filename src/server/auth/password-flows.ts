import "server-only";

import { eq } from "drizzle-orm";

import { recordAudit } from "@/server/audit/audit-log";
import { requireUser, toAuditActor, type Actor } from "@/server/auth/actor";
import { canonicalEmail } from "@/server/auth/email-identity";
import { consumeEmailLink, issueEmailLink } from "@/server/auth/email-links";
import { normaliseEmail } from "@/server/auth/login";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { passwordProblem } from "@/server/auth/password-policy";
import { invalidateUserSessions } from "@/server/auth/sessions";
import type { ServiceContext } from "@/server/context";
import { users, type User } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { mailTemplates } from "@/server/mail/templates";
import { hitRateLimit } from "@/server/rate-limit";

/**
 * Forgot / reset / change password (US-04).
 *
 * Agreed behaviours: only the newest reset link is valid (AC-04.06); the
 * session that changes the password is kept, all others end (AC-04.09);
 * a reset never lifts an administrative lock (AC-04.11).
 *
 * Abuse limits on the request (US-72): PASSWORD_RESET_IP_MAX_PER_HOUR per
 * client IP (a visible 429) and PASSWORD_RESET_EMAIL_MAX_PER_DAY per mailbox
 * (`+tag` / Gmail dots count together). Past the mailbox limit the usual
 * answer comes back but no mail is sent, so the answer still never tells
 * whether an address is registered (AC-04.02).
 */

const HOUR = 60 * 60 * 1000;

export const resetRateLimitedMessage = "短時間に多くのパスワード再設定の申請がありました。しばらく時間をおいてから、もう一度お試しください。";

export const resetRequestedMessage =
  "ご入力のメールアドレスが登録されている場合、パスワード再設定用のリンクをお送りしました。メールをご確認ください。";

export function requestPasswordReset(ctx: ServiceContext, email: string): { message: string } {
  const address = normaliseEmail(email);
  const denied = (note: string) =>
    recordAudit(ctx.db, { actor: { kind: "anonymous", label: address || "anonymous" }, action: "auth.rate_limited", target: { type: "user", label: address || null }, result: "denied", note: `password reset request: ${note}`, ip: ctx.ip, at: ctx.now });

  // Without a client IP (scripts, tests) only the per-mailbox limit applies.
  if (ctx.ip && !hitRateLimit(ctx.db, `reset:ip:${ctx.ip}`, ctx.config.auth.resetIpMaxPerHour, HOUR, ctx.now).allowed) {
    denied("rate limited (ip)");
    throw new AppError("rate_limited", resetRateLimitedMessage, "reset_rate_limited");
  }
  if (address && !hitRateLimit(ctx.db, `reset:email:${canonicalEmail(address)}`, ctx.config.auth.resetEmailMaxPerDay, 24 * HOUR, ctx.now).allowed) {
    denied("rate limited (mailbox)");
    return { message: resetRequestedMessage };
  }

  const user = ctx.db.select().from(users).where(eq(users.email, address)).get();
  if (user && !user.deletedAt) sendResetLink(ctx, user);
  return { message: resetRequestedMessage };
}

/** Issues a reset link for `user`; also used by admins (AC-11.08) and for admin-created accounts. */
export function sendResetLink(ctx: ServiceContext, user: User, kind: "reset" | "setup" = "reset") {
  const ttlMinutes =
    kind === "setup" ? ctx.config.auth.accountSetupLinkHours * 60 : ctx.config.auth.passwordResetLinkMinutes;
  const { url } = issueEmailLink(ctx, user.id, "reset_password", ttlMinutes * 60 * 1000, "/reset-password");
  ctx.mailer.send(
    kind === "setup"
      ? mailTemplates.accountCreated(user.email, url, ctx.config.auth.accountSetupLinkHours)
      : mailTemplates.resetPassword(user.email, url, ttlMinutes)
  );
}

export async function resetPassword(ctx: ServiceContext, token: string, newPassword: string): Promise<void> {
  const problem = passwordProblem(ctx.config, newPassword);
  if (problem) throw new AppError("validation", "入力内容を確認してください。", "weak_password", { password: problem });
  const passwordHash = await hashPassword(newPassword);

  consumeEmailLink(ctx, token, "reset_password", (tx, user) => {
    tx.update(users)
      .set({
        passwordHash,
        mustChangePassword: false,
        // Using the link proves control of the mailbox.
        emailVerifiedAt: user.emailVerifiedAt ?? ctx.now,
        // Clears the temporary sign-in lock, never the administrative one (status).
        failedLoginCount: 0,
        failedLoginWindowStart: null,
        loginLockedUntil: null,
        updatedAt: ctx.now,
      })
      .where(eq(users.id, user.id))
      .run();
    invalidateUserSessions(tx, user.id, ctx.now); // every session, including any open one (AC-04.07)
    recordAudit(tx, {
      actor: { kind: "user", id: user.id, label: user.email },
      action: "auth.password_reset",
      target: { type: "user", id: user.id, label: user.email },
      result: "success",
      ip: ctx.ip,
      at: ctx.now,
    });
  });
}

export async function changePassword(
  ctx: ServiceContext,
  actor: Actor,
  input: { currentPassword: string; newPassword: string }
): Promise<void> {
  const self = requireUser(ctx, actor, "auth.change_password", { type: "user" }, { allowPasswordChangeRequired: true });
  const user = ctx.db.select().from(users).where(eq(users.id, self.user.id)).get();
  if (!user) throw new AppError("unauthenticated", "ログインが必要です。");

  if (!(await verifyPassword(input.currentPassword, user.passwordHash))) {
    throw new AppError("validation", "入力内容を確認してください。", "wrong_current_password", {
      currentPassword: "現在のパスワードが正しくありません。",
    });
  }
  const problem = passwordProblem(ctx.config, input.newPassword);
  if (problem) throw new AppError("validation", "入力内容を確認してください。", "weak_password", { newPassword: problem });
  if (input.newPassword === input.currentPassword) {
    throw new AppError("validation", "入力内容を確認してください。", "same_password", {
      newPassword: "現在とは異なるパスワードを入力してください。",
    });
  }

  const passwordHash = await hashPassword(input.newPassword);
  ctx.db.transaction((tx) => {
    tx.update(users)
      .set({ passwordHash, mustChangePassword: false, updatedAt: ctx.now })
      .where(eq(users.id, user.id))
      .run();
    invalidateUserSessions(tx, user.id, ctx.now, { exceptSessionId: self.sessionId });
    recordAudit(tx, {
      actor: toAuditActor(self),
      action: "auth.password_changed",
      target: { type: "user", id: user.id, label: user.email },
      result: "success",
      ip: ctx.ip,
      at: ctx.now,
    });
  });
}

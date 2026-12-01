import "server-only";

import { eq } from "drizzle-orm";
import { z } from "zod";

import { softDeleteAccount } from "@/server/accounts/accounts";
import { recordAudit } from "@/server/audit/audit-log";
import { deny, requireUser, toAuditActor, type Actor } from "@/server/auth/actor";
import { consumeEmailLink, issueEmailLink } from "@/server/auth/email-links";
import { normaliseEmail } from "@/server/auth/login";
import { verifyPassword } from "@/server/auth/password";
import { invalidateUserSessions } from "@/server/auth/sessions";
import type { ServiceContext } from "@/server/context";
import { users } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { mailTemplates } from "@/server/mail/templates";
import { getPlanView } from "@/server/plans/plans";
import { creditSignupBonus } from "@/server/points/points";

/**
 * Self-service account changes: change email (US-63) and delete my account (US-64).
 *
 * Agreed behaviours:
 * - The new address is used only after it is confirmed from that mailbox;
 *   the old address then receives a notice with a support contact, not an
 *   undo link (ASM-11).
 * - Requesting an address that already belongs to someone gives the same
 *   answer as a free one, and sends nothing (AC-63.04).
 * - Only members can delete themselves; no automatic refund (ASM-08).
 */

export const emailChangeRequestedMessage =
  "ご入力の新しいメールアドレスに確認メールをお送りしました。メール内のリンクを開くと変更が完了します。";

const emailSchema = z.email();

export async function requestEmailChange(
  ctx: ServiceContext,
  actor: Actor,
  input: { currentPassword: string; newEmail: string }
): Promise<{ message: string }> {
  const self = requireUser(ctx, actor, "account.change_email", { type: "user" });
  const user = ctx.db.select().from(users).where(eq(users.id, self.user.id)).get()!;
  const target = { type: "user", id: user.id, label: user.email };

  if (!(await verifyPassword(input.currentPassword ?? "", user.passwordHash))) {
    recordAudit(ctx.db, { actor: toAuditActor(self), action: "account.email_change_requested", target, result: "denied", note: "wrong_password", ip: ctx.ip, at: ctx.now });
    throw new AppError("validation", "入力内容を確認してください。", "wrong_current_password", { currentPassword: "現在のパスワードが正しくありません。" });
  }
  const newEmail = normaliseEmail(input.newEmail ?? "");
  if (!emailSchema.safeParse(newEmail).success) {
    throw new AppError("validation", "入力内容を確認してください。", "invalid_email", { newEmail: "メールアドレスの形式が正しくありません。" });
  }
  if (newEmail === user.email) {
    throw new AppError("validation", "入力内容を確認してください。", "same_email", { newEmail: "現在と同じメールアドレスです。" });
  }

  // Same response whether or not the address is free (no account probing).
  const taken = ctx.db.select({ id: users.id }).from(users).where(eq(users.email, newEmail)).get();
  if (!taken) {
    const hours = ctx.config.auth.emailVerifyLinkHours;
    const { url } = issueEmailLink(ctx, user.id, "change_email", hours * 60 * 60 * 1000, "/account/email/confirm", newEmail);
    ctx.mailer.send(mailTemplates.changeEmailConfirm(newEmail, url, hours));
  }
  recordAudit(ctx.db, { actor: toAuditActor(self), action: "account.email_change_requested", target, result: "success", note: taken ? "address in use (nothing sent)" : undefined, ip: ctx.ip, at: ctx.now });
  return { message: emailChangeRequestedMessage };
}

const maskEmail = (email: string) => {
  const [local, domain] = email.split("@");
  return `${local.slice(0, 2)}${"*".repeat(Math.max(1, local.length - 2))}@${domain}`;
};

/** Confirms a change from the link in the new mailbox. Ends the other sessions (AC-63.06). */
export function confirmEmailChange(ctx: ServiceContext, actor: Actor, token: string): { email: string } {
  const result = consumeEmailLink(ctx, token, "change_email", (tx, user, payload) => {
    const newEmail = payload ?? "";
    const taken = tx.select({ id: users.id }).from(users).where(eq(users.email, newEmail)).get();
    if (!newEmail || (taken && taken.id !== user.id)) {
      throw new AppError("validation", "このメールアドレスは使用できません。別のアドレスでもう一度お手続きください。", "email_taken");
    }
    tx.update(users).set({ email: newEmail, emailVerifiedAt: ctx.now, updatedAt: ctx.now }).where(eq(users.id, user.id)).run();
    const keep = actor.kind === "user" && actor.user.id === user.id ? actor.sessionId : null;
    invalidateUserSessions(tx, user.id, ctx.now, { exceptSessionId: keep });
    recordAudit(tx, {
      actor: { kind: "user", id: user.id, label: newEmail },
      action: "account.email_changed",
      target: { type: "user", id: user.id, label: newEmail },
      result: "success",
      note: `${user.email} → ${newEmail}`,
      ip: ctx.ip,
      at: ctx.now,
    });
    // A member who confirms an address for the first time this way still gets the promised bonus (US-71).
    if (!user.emailVerifiedAt) creditSignupBonus(tx, ctx, { ...user, email: newEmail });
    return { oldEmail: user.email, email: newEmail };
  });
  ctx.mailer.send(mailTemplates.emailChangedNotice(result.oldEmail, maskEmail(result.email), ctx.config.supportEmail));
  return { email: result.email };
}

/** Self-deletion (US-64). Members only; password and explicit confirmation required. */
export async function deleteOwnAccount(ctx: ServiceContext, actor: Actor, input: { password: string; confirmed: boolean }): Promise<void> {
  const self = requireUser(ctx, actor, "account.self_delete", { type: "user" });
  // Editorial accounts are removed by an admin (US-10/US-11), never by themselves (PERM-25).
  if (self.user.role !== "member") deny(ctx, actor, "account.self_delete", { type: "user", id: self.user.id, label: self.user.email });
  const user = ctx.db.select().from(users).where(eq(users.id, self.user.id)).get()!;

  const fields: Record<string, string> = {};
  if (!input.confirmed) fields.confirm = "退会の確認にチェックしてください。";
  if (!(await verifyPassword(input.password ?? "", user.passwordHash))) fields.password = "パスワードが正しくありません。";
  if (Object.keys(fields).length) throw new AppError("validation", "入力内容を確認してください。", "not_confirmed", fields);

  const address = user.email;
  const forfeits = getPlanView(ctx, user.id).status === "active";
  const forfeitedPoints = user.pointsBalance;
  ctx.db.transaction((tx) => {
    softDeleteAccount(tx, ctx, toAuditActor(self), user);
    recordAudit(tx, {
      actor: toAuditActor(self),
      action: "account.self_delete",
      target: { type: "user", id: user.id, label: address },
      result: "success",
      note: [forfeits ? "remaining paid period forfeited" : null, forfeitedPoints > 0 ? `${forfeitedPoints} points forfeited` : null].filter(Boolean).join("; ") || undefined,
      ip: ctx.ip,
      at: ctx.now,
    });
  });
  ctx.mailer.send(mailTemplates.accountDeleted(address));
}

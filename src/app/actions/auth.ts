"use server";

import { redirect } from "next/navigation";

import { field, toFormState, type FormState } from "@/server/actions";
import { login } from "@/server/auth/login";
import { changePassword, requestPasswordReset, resetPassword } from "@/server/auth/password-flows";
import { recordAudit } from "@/server/audit/audit-log";
import { checkRegistrationForm, FORM_TOKEN_FIELD, HONEYPOT_FIELD } from "@/server/auth/bot-guard";
import { register, registrationReceivedMessage, resendVerification, verifyEmail } from "@/server/auth/registration";
import { invalidateSession } from "@/server/auth/sessions";
import { acceptCurrentTerms } from "@/server/auth/terms";
import {
  clearSessionCookie,
  getCurrentActor,
  getRequestContext,
  safeNextPath,
  setSessionCookie,
} from "@/server/request";

/** Thin adapters: parse the form, call the service, map errors to form state. */

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = field(formData, "email");
  const next = safeNextPath(field(formData, "next"));
  const ctx = await getRequestContext();
  const result = await login(ctx, {
    email,
    password: field(formData, "password"),
    remember: formData.get("remember") === "on",
  });
  if (!result.ok) return { ok: false, message: result.message, values: { email } };

  await setSessionCookie(result.session);
  // The seeded admin (and any flagged account) must change the password first (AC-15.08).
  redirect(result.user.mustChangePassword ? "/account/password" : next);
}

export async function logoutAction(): Promise<void> {
  const actor = await getCurrentActor();
  // Invalidate on the server, not only the cookie (AC-02.02). An expired session is fine (AC-02.06).
  if (actor.kind === "user" && actor.sessionId) invalidateSession((await getRequestContext()).db, actor.sessionId, new Date());
  await clearSessionCookie();
  redirect("/");
}

export async function registerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { email: field(formData, "email"), displayName: field(formData, "displayName"), acceptTerms: field(formData, "acceptTerms") };
  const ctx = await getRequestContext();

  // Invisible bot checks (honeypot + time trap) before any work or mail.
  const check = checkRegistrationForm(ctx.config, ctx.now, { honeypot: field(formData, HONEYPOT_FIELD), token: field(formData, FORM_TOKEN_FIELD) });
  if (!check.ok) {
    recordAudit(ctx.db, { actor: { kind: "anonymous", label: values.email || "anonymous" }, action: "account.register", target: { type: "user", label: values.email || null }, result: "denied", note: `bot check: ${check.reason}`, ip: ctx.ip, at: ctx.now });
    // A filled honeypot gets the normal answer, so the bot learns nothing; a person who was just too quick can retry.
    if (check.reason === "honeypot") return { ok: true, message: registrationReceivedMessage };
    return {
      ok: false,
      message: check.reason === "too_fast" ? "送信が早すぎました。数秒おいてから、もう一度「同意して登録する」を押してください。" : "フォームの有効期限が切れました。ページを再読み込みしてから、もう一度お試しください。",
      values,
    };
  }

  try {
    const result = await register(ctx, await getCurrentActor(), {
      email: values.email,
      displayName: values.displayName,
      password: field(formData, "password"),
      acceptTerms: values.acceptTerms === "on",
    });
    return { ok: true, message: result.message };
  } catch (error) {
    return toFormState(error, values);
  }
}

/** Re-consent after a TERMS_VERSION change; back to where the member was going. */
export async function acceptTermsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    acceptCurrentTerms(await getRequestContext(), await getCurrentActor(), field(formData, "acceptTerms") === "on");
  } catch (error) {
    return toFormState(error);
  }
  redirect(safeNextPath(field(formData, "next"), "/account"));
}

export async function verifyEmailAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const { bonusPoints } = verifyEmail(await getRequestContext(), field(formData, "token"));
    return {
      ok: true,
      message: bonusPoints
        ? `メールアドレスの確認が完了しました。新規登録特典として${bonusPoints}ポイントを付与しました。マイページから有料会員と交換できます。`
        : "メールアドレスの確認が完了しました。",
    };
  } catch (error) {
    return toFormState(error);
  }
}

export async function resendVerificationAction(): Promise<FormState> {
  try {
    resendVerification(await getRequestContext(), await getCurrentActor());
    return { ok: true, message: "確認メールを再送しました。" };
  } catch (error) {
    return toFormState(error);
  }
}

export async function forgotPasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const result = requestPasswordReset(await getRequestContext(), field(formData, "email"));
    return { ok: true, message: result.message };
  } catch (error) {
    return toFormState(error, { email: field(formData, "email") });
  }
}

export async function resetPasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const password = field(formData, "password");
  if (password !== field(formData, "passwordConfirm")) {
    return { ok: false, message: "入力内容を確認してください。", fields: { passwordConfirm: "パスワードが一致しません。" } };
  }
  try {
    await resetPassword(await getRequestContext(), field(formData, "token"), password);
    return { ok: true, message: "パスワードを再設定しました。新しいパスワードでログインしてください。" };
  } catch (error) {
    return toFormState(error);
  }
}

export async function changePasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const newPassword = field(formData, "newPassword");
  if (newPassword !== field(formData, "newPasswordConfirm")) {
    return { ok: false, message: "入力内容を確認してください。", fields: { newPasswordConfirm: "パスワードが一致しません。" } };
  }
  try {
    await changePassword(await getRequestContext(), await getCurrentActor(), {
      currentPassword: field(formData, "currentPassword"),
      newPassword,
    });
  } catch (error) {
    return toFormState(error);
  }
  // Outside the try: redirect() throws. The account page shows the success message.
  redirect("/account?passwordChanged=1");
}

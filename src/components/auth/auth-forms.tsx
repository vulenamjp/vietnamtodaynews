"use client";

import { useActionState } from "react";
import Link from "next/link";

import {
  acceptTermsAction,
  changePasswordAction,
  forgotPasswordAction,
  registerAction,
  resendVerificationAction,
  resetPasswordAction,
  verifyEmailAction,
} from "@/app/actions/auth";
import { FormMessage, initialFormState, SubmitButton, TextField } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";

/** Registration (US-03). After success the form is replaced by the "check your mailbox" message. */
export function RegisterForm({ minLength, formToken }: { minLength: number; formToken: string }) {
  const [state, action, pending] = useActionState(registerAction, initialFormState);
  if (state.ok) return <FormMessage state={state} />;

  return (
    <form action={action} className="flex flex-col gap-gutter-md" noValidate>
      <FormMessage state={state} />
      {/* Bot checks (server/auth/bot-guard.ts): when the form was shown, and a field people never see or fill. */}
      <input type="hidden" name="form_token" value={formToken} />
      <div aria-hidden="true" className="absolute -left-[10000px] size-px overflow-hidden">
        <label>
          この欄は空欄のままにしてください
          <input type="text" name="leave_blank" tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>
      <TextField name="email" label="メールアドレス" type="email" autoComplete="email" required defaultValue={state.values?.email} error={state.fields?.email} />
      <TextField name="displayName" label="お名前（任意）" autoComplete="name" defaultValue={state.values?.displayName} />
      <TextField
        name="password"
        label="パスワード"
        type="password"
        autoComplete="new-password"
        required
        minLength={minLength}
        hint={`${minLength}文字以上で入力してください。`}
        error={state.fields?.password}
      />
      {/* Consent is required and recorded server-side (users.terms_version); the box is never pre-checked. */}
      <div className="flex flex-col gap-gutter-xs">
        <label className="flex items-start gap-gutter-xs font-body text-body-md text-foreground">
          <input
            type="checkbox"
            name="acceptTerms"
            id="field-acceptTerms"
            required
            defaultChecked={state.values?.acceptTerms === "on"}
            className="mt-1 size-4 accent-primary"
            aria-invalid={state.fields?.acceptTerms ? true : undefined}
            aria-describedby={state.fields?.acceptTerms ? "acceptTerms-error" : undefined}
          />
          <span>
            <Link href="/legal/terms" target="_blank" className="text-primary underline">
              利用規約
            </Link>
            と
            <Link href="/legal/privacy" target="_blank" className="text-primary underline">
              個人情報保護方針
            </Link>
            に同意します。
          </span>
        </label>
        {state.fields?.acceptTerms ? (
          <p id="acceptTerms-error" className="font-label text-label-md text-destructive">
            {state.fields.acceptTerms}
          </p>
        ) : null}
      </div>
      <SubmitButton pending={pending} className="w-full">
        同意して登録する
      </SubmitButton>
    </form>
  );
}

/** Re-consent after a TERMS_VERSION change (/terms/accept). The box is never pre-checked. */
export function AcceptTermsForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(acceptTermsAction, initialFormState);
  return (
    <form action={action} className="flex flex-col gap-gutter-md" noValidate>
      <input type="hidden" name="next" value={next} />
      <FormMessage state={state} />
      <div className="flex flex-col gap-gutter-xs">
        <label className="flex items-start gap-gutter-xs font-body text-body-md text-foreground">
          <input
            type="checkbox"
            name="acceptTerms"
            id="field-acceptTerms"
            className="mt-1 size-4 accent-primary"
            aria-invalid={state.fields?.acceptTerms ? true : undefined}
            aria-describedby={state.fields?.acceptTerms ? "acceptTerms-error" : undefined}
          />
          <span>
            改定後の
            <Link href="/legal/terms" target="_blank" className="text-primary underline">
              利用規約
            </Link>
            と
            <Link href="/legal/privacy" target="_blank" className="text-primary underline">
              個人情報保護方針
            </Link>
            に同意します。
          </span>
        </label>
        {state.fields?.acceptTerms ? (
          <p id="acceptTerms-error" className="font-label text-label-md text-destructive">
            {state.fields.acceptTerms}
          </p>
        ) : null}
      </div>
      <SubmitButton pending={pending} className="w-full">
        同意して続ける
      </SubmitButton>
    </form>
  );
}

/** Email verification is a POST from a button, so link scanners cannot consume the token. */
export function VerifyEmailForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(verifyEmailAction, initialFormState);
  if (state.ok) {
    return (
      <div className="flex flex-col gap-gutter-md">
        <FormMessage state={state} />
        <Button nativeButton={false} render={<Link href="/account" />} className="h-auto py-gutter-sm font-label text-label-lg">
          マイページへ
        </Button>
      </div>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-gutter-md">
      <input type="hidden" name="token" value={token} />
      <FormMessage state={state} />
      <SubmitButton pending={pending} className="w-full">
        メールアドレスを確認する
      </SubmitButton>
    </form>
  );
}

export function ResendVerificationForm() {
  const [state, action, pending] = useActionState(resendVerificationAction, initialFormState);
  return (
    <form action={action} className="flex flex-col gap-gutter-sm">
      <FormMessage state={state} />
      <SubmitButton pending={pending} variant="outline" className="self-start bg-surface-lowest text-primary">
        確認メールを再送する
      </SubmitButton>
    </form>
  );
}

/** Forgot password (US-04): always the same message (AC-04.01). */
export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState(forgotPasswordAction, initialFormState);
  if (state.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="flex flex-col gap-gutter-md">
      <TextField name="email" label="メールアドレス" type="email" autoComplete="email" required />
      <SubmitButton pending={pending} className="w-full">
        再設定リンクを送信
      </SubmitButton>
    </form>
  );
}

export function ResetPasswordForm({ token, minLength }: { token: string; minLength: number }) {
  const [state, action, pending] = useActionState(resetPasswordAction, initialFormState);
  if (state.ok) {
    return (
      <div className="flex flex-col gap-gutter-md">
        <FormMessage state={state} />
        <Button nativeButton={false} render={<Link href="/login" />} className="h-auto py-gutter-sm font-label text-label-lg">
          ログインへ
        </Button>
      </div>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-gutter-md" noValidate>
      <input type="hidden" name="token" value={token} />
      <FormMessage state={state} />
      <TextField
        name="password"
        label="新しいパスワード"
        type="password"
        autoComplete="new-password"
        required
        hint={`${minLength}文字以上で入力してください。`}
        error={state.fields?.password}
      />
      <TextField name="passwordConfirm" label="新しいパスワード（確認）" type="password" autoComplete="new-password" required error={state.fields?.passwordConfirm} />
      <SubmitButton pending={pending} className="w-full">
        パスワードを再設定
      </SubmitButton>
    </form>
  );
}

export function ChangePasswordForm({ minLength }: { minLength: number }) {
  const [state, action, pending] = useActionState(changePasswordAction, initialFormState);
  return (
    <form action={action} className="flex flex-col gap-gutter-md" noValidate key={state.ok ? "done" : "form"}>
      <FormMessage state={state} />
      <TextField name="currentPassword" label="現在のパスワード" type="password" autoComplete="current-password" required error={state.fields?.currentPassword} />
      <TextField
        name="newPassword"
        label="新しいパスワード"
        type="password"
        autoComplete="new-password"
        required
        hint={`${minLength}文字以上で入力してください。`}
        error={state.fields?.newPassword}
      />
      <TextField name="newPasswordConfirm" label="新しいパスワード（確認）" type="password" autoComplete="new-password" required error={state.fields?.newPasswordConfirm} />
      <SubmitButton pending={pending} className="self-start">
        パスワードを変更
      </SubmitButton>
    </form>
  );
}

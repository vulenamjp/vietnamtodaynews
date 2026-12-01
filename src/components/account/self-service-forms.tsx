"use client";

import { useActionState } from "react";
import Link from "next/link";

import { confirmEmailChangeAction, deleteOwnAccountAction, requestEmailChangeAction, setDigestAction, unsubscribeDigestAction } from "@/app/actions/account";
import { FormMessage, initialFormState, SubmitButton, TextField } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";

/** US-63 step 1: current password + new address. */
export function ChangeEmailForm() {
  const [state, action, pending] = useActionState(requestEmailChangeAction, initialFormState);
  if (state.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="flex flex-col gap-gutter-md" noValidate>
      <FormMessage state={state} />
      <TextField name="newEmail" label="新しいメールアドレス" type="email" autoComplete="email" required defaultValue={state.values?.newEmail} error={state.fields?.newEmail} />
      <TextField name="currentPassword" label="現在のパスワード" type="password" autoComplete="current-password" required error={state.fields?.currentPassword} />
      <SubmitButton pending={pending} variant="outline" className="self-start bg-surface-lowest text-primary">
        確認メールを送信
      </SubmitButton>
    </form>
  );
}

/** US-63 step 2: confirm from the link in the new mailbox. */
export function ConfirmEmailChangeForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(confirmEmailChangeAction, initialFormState);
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
        メールアドレスを変更する
      </SubmitButton>
    </form>
  );
}

/** US-64: password + explicit confirmation. */
export function DeleteAccountForm() {
  const [state, action, pending] = useActionState(deleteOwnAccountAction, initialFormState);
  return (
    <form action={action} className="flex flex-col gap-gutter-md" noValidate>
      <FormMessage state={state} />
      <TextField name="password" label="パスワード" type="password" autoComplete="current-password" required error={state.fields?.password} />
      <div className="flex flex-col gap-gutter-xs">
        <label className="flex items-start gap-gutter-xs font-body text-body-md text-foreground">
          <input type="checkbox" name="confirm" className="mt-1 size-4 accent-destructive" aria-invalid={state.fields?.confirm ? true : undefined} aria-describedby={state.fields?.confirm ? "confirm-error" : undefined} />
          上記の内容を理解し、退会します。
        </label>
        {state.fields?.confirm ? (
          <p id="confirm-error" className="font-label text-label-md text-destructive">
            {state.fields.confirm}
          </p>
        ) : null}
      </div>
      <SubmitButton pending={pending} variant="destructive" className="self-start">
        退会する
      </SubmitButton>
    </form>
  );
}

/** US-67: the daily digest switch on the account page. */
export function DigestForm({ subscribed }: { subscribed: boolean }) {
  const [state, action, pending] = useActionState(setDigestAction, initialFormState);
  return (
    <form action={action} className="flex flex-col gap-gutter-sm">
      <input type="hidden" name="subscribed" value={String(!subscribed)} />
      <FormMessage state={state} />
      <p className="font-body text-body-md text-foreground">
        現在の設定：<strong>{subscribed ? "受け取る" : "受け取らない"}</strong>
      </p>
      <SubmitButton pending={pending} variant="outline" className="self-start bg-surface-lowest text-primary">
        {subscribed ? "配信を停止する" : "毎朝受け取る"}
      </SubmitButton>
    </form>
  );
}

/** US-67: unsubscribe page reached from the email (no sign-in). */
export function UnsubscribeDigestForm({ u, s }: { u: string; s: string }) {
  const [state, action, pending] = useActionState(unsubscribeDigestAction, initialFormState);
  if (state.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="flex flex-col gap-gutter-md">
      <input type="hidden" name="u" value={u} />
      <input type="hidden" name="s" value={s} />
      <FormMessage state={state} />
      <SubmitButton pending={pending} className="w-full">
        配信を停止する
      </SubmitButton>
    </form>
  );
}
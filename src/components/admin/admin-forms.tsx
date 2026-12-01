"use client";

import { useActionState } from "react";

import {
  activatePlanAction,
  cancelPlanAction,
  changeRoleAction,
  createAccountAction,
  deleteAccountAction,
  renewPlanAction,
  sendResetAction,
  setLockAction,
  updateAccountAction,
} from "@/app/actions/admin";
import { FormMessage, initialFormState, SubmitButton, TextField, type FormState } from "@/components/forms/form-parts";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;
type Option = { value: string; label: string };

const selectClass = "w-full [&_select]:h-10 [&_select]:rounded-sm [&_select]:bg-surface-lowest [&_select]:font-body [&_select]:text-body-md";

function SelectField({ name, label, options, defaultValue, error, id }: { name: string; label: string; options: Option[]; defaultValue?: string; error?: string; id?: string }) {
  const fieldId = id ?? `field-${name}`;
  return (
    <div className="flex flex-col gap-gutter-xs">
      <Label htmlFor={fieldId} className="font-label text-label-lg text-foreground">
        {label}
      </Label>
      <NativeSelect id={fieldId} name={name} defaultValue={defaultValue} className={selectClass} aria-invalid={error ? true : undefined}>
        {options.map((option) => (
          <NativeSelectOption key={option.value} value={option.value}>
            {option.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {error ? <p className="font-label text-label-md text-destructive">{error}</p> : null}
    </div>
  );
}

function useForm(action: Action) {
  return useActionState(action, initialFormState);
}

export function CreateAccountForm({ roles }: { roles: Option[] }) {
  const [state, action, pending] = useForm(createAccountAction);
  return (
    <form action={action} className="flex max-w-lg flex-col gap-gutter-md" noValidate>
      <FormMessage state={state} />
      <TextField name="email" label="メールアドレス" type="email" required defaultValue={state.values?.email} error={state.fields?.email} />
      <TextField name="displayName" label="表示名" defaultValue={state.values?.displayName} />
      <SelectField name="role" label="ロール" options={roles} defaultValue={state.values?.role ?? roles.at(-1)?.value} error={state.fields?.role} />
      <p className="font-body text-label-md text-on-surface-variant">
        パスワードは設定しません。本人にパスワード設定用のリンクがメールで送信されます。
      </p>
      <SubmitButton pending={pending} className="self-start">
        アカウントを作成
      </SubmitButton>
    </form>
  );
}

export function EditAccountForm({ userId, email, displayName }: { userId: string; email: string; displayName: string }) {
  const [state, action, pending] = useForm(updateAccountAction);
  return (
    <form action={action} className="flex flex-col gap-gutter-md" noValidate>
      <input type="hidden" name="userId" value={userId} />
      <FormMessage state={state} />
      <TextField id="edit-email" name="email" label="メールアドレス" type="email" defaultValue={state.values?.email ?? email} error={state.fields?.email} />
      <TextField id="edit-displayName" name="displayName" label="表示名" defaultValue={state.values?.displayName ?? displayName} />
      <SubmitButton pending={pending} variant="outline" className="self-start bg-surface-lowest text-primary">
        保存する
      </SubmitButton>
    </form>
  );
}

export function ChangeRoleForm({ userId, current, roles }: { userId: string; current: string; roles: Option[] }) {
  const [state, action, pending] = useForm(changeRoleAction);
  return (
    <form action={action} className="flex flex-col gap-gutter-sm">
      <input type="hidden" name="userId" value={userId} />
      <FormMessage state={state} />
      <SelectField id="change-role" name="role" label="ロール" options={roles} defaultValue={current} error={state.fields?.role} />
      <p className="font-body text-label-md text-on-surface-variant">変更すると対象ユーザーのログインはすべて解除されます。</p>
      <SubmitButton pending={pending} variant="outline" className="self-start bg-surface-lowest text-primary">
        ロールを変更
      </SubmitButton>
    </form>
  );
}

/** One-button actions (lock / unlock / send reset link). */
export function ButtonActionForm({
  kind,
  userId,
  locked,
  label,
  description,
}: {
  kind: "lock" | "reset";
  userId: string;
  locked?: boolean;
  label: string;
  description?: string;
}) {
  const [state, action, pending] = useForm(kind === "lock" ? setLockAction : sendResetAction);
  return (
    <form action={action} className="flex flex-col gap-gutter-sm">
      <input type="hidden" name="userId" value={userId} />
      {kind === "lock" ? <input type="hidden" name="locked" value={String(Boolean(locked))} /> : null}
      <FormMessage state={state} />
      {description ? <p className="font-body text-body-md text-on-surface-variant">{description}</p> : null}
      <SubmitButton pending={pending} variant={kind === "lock" && locked ? "destructive" : "outline"} className="self-start">
        {label}
      </SubmitButton>
    </form>
  );
}

export function DeleteAccountForm({ userId, email }: { userId: string; email: string }) {
  const [state, action, pending] = useForm(deleteAccountAction);
  return (
    <form action={action} className="flex flex-col gap-gutter-sm" noValidate>
      <input type="hidden" name="userId" value={userId} />
      <FormMessage state={state} />
      <p className="font-body text-body-md text-on-surface-variant">
        {email} を削除します。ログインはすべて解除され、このアカウントが所有する記事はすべて一時保管テーブルへ移動します（公開中の記事は非公開にしてから移動、30日後に完全削除）。
      </p>
      <TextField name="confirm" label="確認のため DELETE と入力" autoComplete="off" error={state.fields?.confirm} />
      <SubmitButton pending={pending} variant="destructive" className="self-start">
        アカウントを削除
      </SubmitButton>
    </form>
  );
}

const cycleOptions: Option[] = [
  { value: "monthly", label: "月額（1ヶ月）" },
  { value: "yearly", label: "年額（1年）" },
];

export function ActivatePlanForm({ userId, requestId, cycle, today }: { userId: string; requestId: string; cycle: string; today: string }) {
  const [state, action, pending] = useForm(activatePlanAction);
  return (
    <form action={action} className="flex flex-col gap-gutter-md" noValidate>
      <input type="hidden" name="requestId" value={requestId} />
      <input type="hidden" name="userId" value={userId} />
      <FormMessage state={state} />
      <div className="grid gap-gutter-md sm:grid-cols-2">
        <SelectField id="activate-cycle" name="cycle" label="期間" options={cycleOptions} defaultValue={state.values?.cycle ?? cycle} error={state.fields?.cycle} />
        <TextField id="activate-startOn" name="startOn" label="開始日" type="date" defaultValue={state.values?.startOn ?? today} error={state.fields?.startOn} hint="有効期限は自動計算されます。" />
      </div>
      <TextField id="activate-note" name="note" label="メモ（任意）" placeholder="例：振込番号 CK-20261130-001" defaultValue={state.values?.note} />
      <SubmitButton pending={pending} className="self-start">
        入金を確認して有効化
      </SubmitButton>
    </form>
  );
}

export function RenewPlanForm({ userId, cycle }: { userId: string; cycle: string }) {
  const [state, action, pending] = useForm(renewPlanAction);
  return (
    <form action={action} className="flex flex-col gap-gutter-md" noValidate>
      <input type="hidden" name="userId" value={userId} />
      <FormMessage state={state} />
      <SelectField id="renew-cycle" name="cycle" label="更新期間" options={cycleOptions} defaultValue={state.values?.cycle ?? cycle} />
      <TextField id="renew-note" name="note" label="メモ（任意）" defaultValue={state.values?.note} />
      <p className="font-body text-label-md text-on-surface-variant">有効期間中は現在の有効期限から、期限切れ・解約済みの場合は本日から1期間を追加します。</p>
      <SubmitButton pending={pending} variant="outline" className="self-start bg-surface-lowest text-primary">
        プランを更新
      </SubmitButton>
    </form>
  );
}

export function CancelPlanForm({ userId }: { userId: string }) {
  const [state, action, pending] = useForm(cancelPlanAction);
  return (
    <form action={action} className="flex flex-col gap-gutter-sm" noValidate>
      <input type="hidden" name="userId" value={userId} />
      <FormMessage state={state} />
      <div className="flex flex-col gap-gutter-xs">
        <Label htmlFor="cancel-reason" className="font-label text-label-lg text-foreground">
          解約理由（必須）
        </Label>
        <Textarea
          id="cancel-reason"
          name="reason"
          defaultValue={state.values?.reason}
          aria-invalid={state.fields?.reason ? true : undefined}
          className="rounded-sm bg-surface-lowest font-body text-body-md"
        />
        {state.fields?.reason ? <p className="font-label text-label-md text-destructive">{state.fields.reason}</p> : null}
      </div>
      <SubmitButton pending={pending} variant="destructive" className="self-start">
        プランを解約
      </SubmitButton>
    </form>
  );
}

"use client";

import { useActionState } from "react";

import { updateProfileAction } from "@/app/actions/account";
import { FormMessage, initialFormState, SubmitButton, TextField } from "@/components/forms/form-parts";

export function ProfileForm({ displayName }: { displayName: string }) {
  const [state, action, pending] = useActionState(updateProfileAction, initialFormState);
  return (
    <form action={action} className="flex flex-col gap-gutter-md">
      <FormMessage state={state} />
      <TextField name="displayName" label="表示名" defaultValue={displayName} maxLength={80} autoComplete="name" />
      <SubmitButton pending={pending} variant="outline" className="self-start bg-surface-lowest text-primary">
        保存する
      </SubmitButton>
    </form>
  );
}

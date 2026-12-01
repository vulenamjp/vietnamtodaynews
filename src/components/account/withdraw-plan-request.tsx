"use client";

import { useActionState, useState } from "react";

import { withdrawPlanRequestAction } from "@/app/actions/account";
import { FormMessage, initialFormState, SubmitButton } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";

/**
 * 申込みの撤回: two steps (open → confirm) so a stray click never drops a
 * request. Members who have already paid are told to contact support
 * instead, because the money has to be matched by a person.
 */
export function WithdrawPlanRequest({ from = "account" }: { from?: "account" | "subscribe" }) {
  const [open, setOpen] = useState(false);
  // On success the action redirects; the target page shows 取り消しました.
  const [state, action, pending] = useActionState(withdrawPlanRequestAction, initialFormState);

  if (!open) {
    return (
      <Button type="button" variant="outline" className="self-start" onClick={() => setOpen(true)}>
        お申し込みを取り消す
      </Button>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-gutter-sm rounded-sm border border-destructive/40 bg-destructive/5 p-gutter-sm" id="withdraw-plan-request">
      <input type="hidden" name="from" value={from} />
      <FormMessage state={state} />
      <p className="font-body text-body-md text-foreground">
        確認待ちのお申し込みを取り消します。<strong>すでにお振込済みの場合は取り消さず</strong>、お問い合わせ窓口までご連絡ください。
      </p>
      <div className="flex flex-wrap gap-gutter-sm">
        <SubmitButton pending={pending} variant="destructive">
          取り消しを確定する
        </SubmitButton>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
          やめる
        </Button>
      </div>
    </form>
  );
}

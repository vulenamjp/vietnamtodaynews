"use client";

import { useActionState, useState } from "react";

import { reviewAction, type ReviewOp } from "@/app/actions/review";
import { FormMessage, initialFormState, TextField } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

/**
 * Forms of the review page. All submit to one Server Action with an `op`
 * name; permission and state checks happen on the server.
 */

function useReview() {
  return useActionState(reviewAction, initialFormState);
}

function Hidden({ op, articleId }: { op: ReviewOp; articleId: string }) {
  return (
    <>
      <input type="hidden" name="op" value={op} />
      <input type="hidden" name="articleId" value={articleId} />
    </>
  );
}

/** A single-button operation (approve, publish, cancel schedule …). */
export function ReviewButton({
  op,
  articleId,
  label,
  variant = "default",
  size,
  returnTo,
}: {
  op: ReviewOp;
  articleId: string;
  label: string;
  variant?: "default" | "outline" | "destructive";
  size?: "sm";
  /** "queue": come back to /review afterwards instead of the article's review page. */
  returnTo?: "queue";
}) {
  const [state, action, pending] = useReview();
  return (
    <form action={action} className="flex flex-col gap-gutter-xs">
      <Hidden op={op} articleId={articleId} />
      {returnTo ? <input type="hidden" name="returnTo" value={returnTo} /> : null}
      <FormMessage state={state} />
      <Button type="submit" variant={variant} size={size} disabled={pending} className={variant === "outline" ? "bg-surface-lowest" : undefined}>
        {pending ? "処理中…" : label}
      </Button>
    </form>
  );
}

/** Reject / unpublish: a mandatory reason (AC-32.03, AC-34.01). */
export function ReasonForm({ op, articleId, label, placeholder }: { op: ReviewOp; articleId: string; label: string; placeholder: string }) {
  const [state, action, pending] = useReview();
  const id = `reason-${op}`;
  return (
    <form action={action} className="flex flex-col gap-gutter-xs" noValidate>
      <Hidden op={op} articleId={articleId} />
      <FormMessage state={state} />
      <Label htmlFor={id} className="font-label text-label-lg text-foreground">
        理由（必須）
      </Label>
      <Textarea
        id={id}
        name="reason"
        required
        placeholder={placeholder}
        defaultValue={state.values?.reason}
        aria-invalid={state.fields?.reason ? true : undefined}
        className="min-h-20 rounded-sm bg-surface-lowest font-body text-body-md"
      />
      {state.fields?.reason ? <p className="font-label text-label-md text-destructive">{state.fields.reason}</p> : null}
      <Button type="submit" variant="destructive" disabled={pending} className="self-start">
        {pending ? "処理中…" : label}
      </Button>
    </form>
  );
}

/** Schedule or reschedule; the time is typed in JST (AC-36.03). */
export function ScheduleForm({ op, articleId, defaultValue, label }: { op: ReviewOp; articleId: string; defaultValue: string; label: string }) {
  const [state, action, pending] = useReview();
  return (
    <form action={action} className="flex flex-col gap-gutter-xs" noValidate>
      <Hidden op={op} articleId={articleId} />
      <FormMessage state={state} />
      <TextField
        id={`publish-at-${op}`}
        name="publishAt"
        type="datetime-local"
        label="公開日時（日本時間）"
        required
        defaultValue={state.values?.publishAt || defaultValue}
        error={state.fields?.publishAt}
      />
      <Button type="submit" variant="outline" disabled={pending} className="self-start bg-surface-lowest">
        {pending ? "処理中…" : label}
      </Button>
    </form>
  );
}

/** Set or edit the unlock window (US-37): quick 12h / 24h or a custom end; never unbounded. */
export function UnlockForm({
  articleId,
  mode,
  defaultStart,
  defaultEnd,
}: {
  articleId: string;
  mode: "set" | "update";
  defaultStart: string;
  defaultEnd: string;
}) {
  const [state, action, pending] = useReview();
  const [duration, setDuration] = useState(state.values?.duration || (mode === "set" ? "12h" : "custom"));
  return (
    <form action={action} className="flex flex-col gap-gutter-sm" noValidate>
      <Hidden op={mode === "set" ? "setUnlock" : "updateUnlock"} articleId={articleId} />
      <FormMessage state={state} />
      <TextField
        id={`unlock-start-${mode}`}
        name="startsAt"
        type="datetime-local"
        label="開始（日本時間）"
        hint={mode === "set" ? "初期値は公開日時（公開予約中は予約日時。予約変更に合わせて移動します）。" : undefined}
        defaultValue={state.values?.startsAt || defaultStart}
        error={state.fields?.startsAt}
      />
      <fieldset className="flex flex-col gap-gutter-xs">
        <legend className="font-label text-label-lg text-foreground">期間</legend>
        <div className="flex flex-wrap gap-gutter-md font-body text-body-md">
          {[
            ["12h", "12時間"],
            ["24h", "24時間"],
            ["custom", "終了日時を指定"],
          ].map(([value, text]) => (
            <label key={value} className="flex items-center gap-gutter-xs">
              <input type="radio" name="duration" value={value} checked={duration === value} onChange={() => setDuration(value)} />
              {text}
            </label>
          ))}
        </div>
      </fieldset>
      {duration === "custom" ? (
        <TextField
          id={`unlock-end-${mode}`}
          name="endsAt"
          type="datetime-local"
          label="終了（日本時間）"
          required
          defaultValue={state.values?.endsAt || defaultEnd}
          error={state.fields?.endsAt}
        />
      ) : null}
      <Button type="submit" variant="outline" disabled={pending} className="self-start bg-surface-lowest">
        {pending ? "処理中…" : mode === "set" ? "無料公開を設定" : "無料公開期間を変更"}
      </Button>
    </form>
  );
}

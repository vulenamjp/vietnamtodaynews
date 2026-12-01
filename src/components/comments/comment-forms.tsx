"use client";

import { useActionState, useState } from "react";

import {
  deleteOwnCommentAction,
  moderateCommentAction,
  postCommentAction,
  reportCommentAction,
  setCommentsClosedAction,
} from "@/app/actions/comments";
import { FormMessage, initialFormState, SubmitButton, TextField, type FormState } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export function PostCommentForm({ articleId, maxChars }: { articleId: string; maxChars: number }) {
  const [state, action, pending] = useActionState(postCommentAction, initialFormState);
  return <PostCommentFields key={state.ok ? `posted-${state.values?.posted}` : "form"} articleId={articleId} maxChars={maxChars} state={state} action={action} pending={pending} />;
}

function PostCommentFields({ articleId, maxChars, state, action, pending }: { articleId: string; maxChars: number; state: FormState; action: (fd: FormData) => void; pending: boolean }) {
  const [length, setLength] = useState(state.ok ? 0 : [...(state.values?.body ?? "")].length);
  return (
    <form action={action} className="flex flex-col gap-gutter-sm" noValidate>
      <input type="hidden" name="articleId" value={articleId} />
      <FormMessage state={state} />
      <Label htmlFor="comment-body" className="font-label text-label-lg text-foreground">
        コメントを書く
      </Label>
      <Textarea
        id="comment-body"
        name="body"
        rows={4}
        defaultValue={state.ok ? "" : state.values?.body}
        aria-invalid={state.fields?.body ? true : undefined}
        aria-describedby="comment-body-count"
        onChange={(e) => setLength([...e.target.value].length)}
        className="rounded-sm bg-surface-lowest font-body text-body-md"
      />
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <p id="comment-body-count" className={length > maxChars ? "font-label text-label-md text-destructive" : "font-label text-label-md text-on-surface-variant"}>
          {length} / {maxChars}文字 ・ テキストのみ（URLはリンクになりません）
        </p>
        <SubmitButton pending={pending}>投稿する</SubmitButton>
      </div>
      {state.fields?.body ? <p className="font-label text-label-md text-destructive">{state.fields.body}</p> : null}
    </form>
  );
}

export function DeleteOwnCommentButton({ commentId }: { commentId: string }) {
  const [state, action, pending] = useActionState(deleteOwnCommentAction, initialFormState);
  const [confirming, setConfirming] = useState(false);
  return (
    <form action={action} className="flex items-center gap-gutter-xs">
      <input type="hidden" name="commentId" value={commentId} />
      {state.ok === false ? <FormMessage state={state} /> : null}
      {confirming ? (
        <>
          <span className="font-label text-label-md text-on-surface-variant">削除しますか？</span>
          <Button type="submit" size="sm" variant="destructive" disabled={pending}>
            削除
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setConfirming(false)}>
            やめる
          </Button>
        </>
      ) : (
        <Button type="button" size="sm" variant="ghost" onClick={() => setConfirming(true)}>
          削除
        </Button>
      )}
    </form>
  );
}

const reportReasons = ["スパム・宣伝", "誹謗中傷・差別", "個人情報", "記事と無関係", "その他"];

export function ReportCommentForm({ commentId, reported }: { commentId: string; reported: boolean }) {
  const [state, action, pending] = useActionState(reportCommentAction, initialFormState);
  if (reported || state.ok) return <span className="font-label text-label-md text-on-surface-variant">{state.message ?? "通報済み"}</span>;
  return (
    <details className="group">
      <summary className="cursor-pointer list-none font-label text-label-md text-on-surface-variant hover:text-foreground">通報</summary>
      <form action={action} className="mt-gutter-xs flex flex-wrap items-center gap-gutter-xs">
        <input type="hidden" name="commentId" value={commentId} />
        <select name="reason" aria-label="通報の理由" defaultValue="" required className="h-8 rounded-sm border border-border bg-surface-lowest px-2 font-body text-body-sm">
          <option value="" disabled>
            理由を選択
          </option>
          {reportReasons.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        <Button type="submit" size="sm" variant="outline" disabled={pending} className="bg-surface-lowest">
          送信
        </Button>
        {state.ok === false ? <FormMessage state={state} /> : null}
      </form>
    </details>
  );
}

/** Hide / delete need a reason; restore also clears the reports (US-66). */
export function ModerateCommentForm({ commentId, hidden }: { commentId: string; hidden: boolean }) {
  const [state, action, pending] = useActionState(moderateCommentAction, initialFormState);
  return (
    <form action={action} className="flex flex-col gap-gutter-xs" noValidate>
      <input type="hidden" name="commentId" value={commentId} />
      <FormMessage state={state} />
      <TextField id={`reason-${commentId}`} name="reason" label="理由（非表示・削除は必須）" defaultValue={state.ok ? "" : state.values?.reason} error={state.fields?.reason} maxLength={500} />
      <div className="flex flex-wrap gap-gutter-xs">
        {hidden ? (
          <Button type="submit" name="op" value="restore" size="sm" variant="outline" disabled={pending} className="bg-surface-lowest">
            公開に戻す
          </Button>
        ) : (
          <>
            <Button type="submit" name="op" value="hide" size="sm" variant="outline" disabled={pending} className="bg-surface-lowest">
              非表示にする
            </Button>
            <Button type="submit" name="op" value="restore" size="sm" variant="ghost" disabled={pending}>
              問題なし（通報をクリア）
            </Button>
          </>
        )}
        <Button type="submit" name="op" value="delete" size="sm" variant="destructive" disabled={pending}>
          削除する
        </Button>
      </div>
    </form>
  );
}

export function CloseCommentsForm({ articleId, closed }: { articleId: string; closed: boolean }) {
  const [state, action, pending] = useActionState(setCommentsClosedAction, initialFormState);
  return (
    <form action={action} className="flex flex-col gap-gutter-xs" noValidate>
      <input type="hidden" name="articleId" value={articleId} />
      <input type="hidden" name="closed" value={String(!closed)} />
      <FormMessage state={state} />
      <div className="flex flex-wrap items-end gap-gutter-xs">
        {closed ? null : <TextField id={`close-reason-${articleId}`} name="reason" label="受付終了の理由" className="min-w-0 flex-1" error={state.fields?.reason} maxLength={500} />}
        <SubmitButton pending={pending} variant="outline" className="bg-surface-lowest text-primary">
          {closed ? "コメント受付を再開" : "コメント受付を終了"}
        </SubmitButton>
      </div>
    </form>
  );
}

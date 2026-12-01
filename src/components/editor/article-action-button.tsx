"use client";

import { useActionState, useId, useState } from "react";

import {
  cancelRevisionAction,
  createRevisionAction,
  deleteArticleAction,
  restoreArticleAction,
  submitArticleAction,
  submitRevisionAction,
  withdrawArticleAction,
} from "@/app/actions/articles";
import { FormMessage, initialFormState } from "@/components/forms/form-parts";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

const actions = {
  submit: submitArticleAction,
  withdraw: withdrawArticleAction,
  delete: deleteArticleAction,
  restore: restoreArticleAction,
  createRevision: createRevisionAction,
  cancelRevision: cancelRevisionAction,
  submitRevision: submitRevisionAction,
} as const;

export type ArticleActionKind = keyof typeof actions;

/**
 * One article operation as a button. With `confirm`, the action only runs
 * after the dialog is confirmed; cancelling changes nothing (AC-22.10).
 * A disabled button shows why it is disabled (AC-22.07).
 */
export function ArticleActionButton({
  kind,
  articleId,
  label,
  variant = "outline",
  confirm,
  disabledReason,
}: {
  kind: ArticleActionKind;
  articleId: string;
  label: string;
  variant?: "default" | "outline" | "destructive" | "ghost";
  confirm?: { title: string; description: string; confirmLabel: string };
  disabledReason?: string | null;
}) {
  const [state, formAction, pending] = useActionState(actions[kind], initialFormState);
  const [open, setOpen] = useState(false);
  const formId = `article-action-${kind}-${useId()}`;

  if (disabledReason) {
    const reasonId = `${formId}-reason`;
    return (
      <div className="flex max-w-xs flex-col gap-gutter-xs">
        <Button type="button" variant={variant} disabled aria-describedby={reasonId}>
          {label}
        </Button>
        <p id={reasonId} className="font-body text-label-md text-on-surface-variant">
          {disabledReason}
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-gutter-xs">
      <form id={formId} action={formAction}>
        <input type="hidden" name="articleId" value={articleId} />
        <Button
          type={confirm ? "button" : "submit"}
          variant={variant}
          disabled={pending}
          onClick={confirm ? () => setOpen(true) : undefined}
          className={variant === "outline" ? "bg-surface-lowest" : undefined}
        >
          {pending ? "処理中…" : label}
        </Button>
      </form>
      {state.message ? <FormMessage state={state} className="max-w-md" /> : null}
      {confirm ? (
        <AlertDialog open={open} onOpenChange={setOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{confirm.title}</AlertDialogTitle>
              <AlertDialogDescription>{confirm.description}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>キャンセル</AlertDialogCancel>
              <Button type="submit" form={formId} variant={variant === "destructive" ? "destructive" : "default"} onClick={() => setOpen(false)}>
                {confirm.confirmLabel}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
    </div>
  );
}

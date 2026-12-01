"use client";

import { useActionState, useId, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";

import {
  createCategoryAction,
  deleteCategoryAction,
  moveCategoryAction,
  setCategoryHiddenAction,
  updateCategoryAction,
} from "@/app/actions/categories";
import { FormMessage, initialFormState, SubmitButton, TextField } from "@/components/forms/form-parts";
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

const slugHint = "半角英小文字・数字・ハイフン（2〜40文字）。記事のURLに使われます。";

export function CreateCategoryForm() {
  const [state, action, pending] = useActionState(createCategoryAction, initialFormState);
  return (
    <form action={action} className="flex flex-col gap-gutter-md" noValidate key={state.ok ? `done-${state.message}` : "form"}>
      <FormMessage state={state} />
      <div className="grid gap-gutter-md sm:grid-cols-2">
        <TextField id="new-category-name" name="name" label="カテゴリ名" required defaultValue={state.ok ? "" : state.values?.name} error={state.fields?.name} />
        <TextField id="new-category-slug" name="slug" label="スラッグ" required autoComplete="off" hint={slugHint} defaultValue={state.ok ? "" : state.values?.slug} error={state.fields?.slug} />
      </div>
      <SubmitButton pending={pending} className="self-start">
        カテゴリを追加
      </SubmitButton>
    </form>
  );
}

/** Rename and (while nothing in it was ever published) change the slug (AC-60.03/04). */
export function EditCategoryForm({ id, name, slug, slugEditable }: { id: string; name: string; slug: string; slugEditable: boolean }) {
  const [state, action, pending] = useActionState(updateCategoryAction, initialFormState);
  return (
    <form action={action} className="flex flex-col gap-gutter-sm" noValidate>
      <input type="hidden" name="id" value={id} />
      {slugEditable ? null : <input type="hidden" name="slug" value={slug} />}
      <FormMessage state={state} />
      <div className="grid gap-gutter-sm sm:grid-cols-2">
        <TextField id={`category-${id}-name`} name="name" label="カテゴリ名" required defaultValue={state.values?.name ?? name} error={state.fields?.name} />
        <TextField
          id={`category-${id}-slug`}
          name={slugEditable ? "slug" : "slug-display"}
          label="スラッグ"
          defaultValue={slugEditable ? (state.values?.slug ?? slug) : slug}
          disabled={!slugEditable}
          hint={slugEditable ? slugHint : "公開された記事のURLに使われているため変更できません。"}
          error={state.fields?.slug}
        />
      </div>
      <SubmitButton pending={pending} variant="outline" className="self-start bg-surface-lowest text-primary">
        保存
      </SubmitButton>
    </form>
  );
}

export function SmallActionForm({
  action: serverAction,
  hidden,
  children,
  label,
  variant = "outline",
  disabled,
}: {
  action: typeof moveCategoryAction;
  hidden: Record<string, string>;
  children: React.ReactNode;
  label: string;
  variant?: "outline" | "destructive";
  disabled?: boolean;
}) {
  const [state, action, pending] = useActionState(serverAction, initialFormState);
  return (
    <form action={action} className="flex flex-col gap-gutter-xs">
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <Button type="submit" size="sm" variant={variant} disabled={pending || disabled} aria-label={label} className={variant === "outline" ? "bg-surface-lowest" : undefined}>
        {children}
      </Button>
      {state.ok === false && state.message ? <FormMessage state={state} className="max-w-xs" /> : null}
    </form>
  );
}

export function MoveCategoryButtons({ id, name, isFirst, isLast }: { id: string; name: string; isFirst: boolean; isLast: boolean }) {
  return (
    <div className="flex gap-gutter-xs">
      <SmallActionForm action={moveCategoryAction} hidden={{ id, direction: "up" }} label={`${name}を上へ`} disabled={isFirst}>
        <ArrowUp aria-hidden="true" />
      </SmallActionForm>
      <SmallActionForm action={moveCategoryAction} hidden={{ id, direction: "down" }} label={`${name}を下へ`} disabled={isLast}>
        <ArrowDown aria-hidden="true" />
      </SmallActionForm>
    </div>
  );
}

export function HideCategoryButton({ id, name, hidden }: { id: string; name: string; hidden: boolean }) {
  return (
    <SmallActionForm action={setCategoryHiddenAction} hidden={{ id, hidden: String(!hidden) }} label={hidden ? `${name}を表示する` : `${name}を非表示にする`}>
      {hidden ? "表示する" : "非表示にする"}
    </SmallActionForm>
  );
}

/** Delete with a confirmation dialog; categories that hold articles show why they cannot be deleted (AC-60.07). */
export function DeleteCategoryButton({ id, name, articleCount }: { id: string; name: string; articleCount: number }) {
  const [state, action, pending] = useActionState(deleteCategoryAction, initialFormState);
  const [open, setOpen] = useState(false);
  const formId = `delete-category-${useId()}`;
  if (articleCount > 0) {
    return <p className="max-w-[12rem] font-body text-label-md text-on-surface-variant">記事が{articleCount}件あるため削除できません（非表示にできます）。</p>;
  }
  return (
    <div className="flex flex-col gap-gutter-xs">
      <form id={formId} action={action}>
        <input type="hidden" name="id" value={id} />
        <Button type="button" size="sm" variant="destructive" disabled={pending} onClick={() => setOpen(true)}>
          {pending ? "処理中…" : "削除"}
        </Button>
      </form>
      {state.ok === false && state.message ? <FormMessage state={state} className="max-w-xs" /> : null}
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>カテゴリ「{name}」を削除しますか？</AlertDialogTitle>
            <AlertDialogDescription>このカテゴリには記事がありません。削除すると、カテゴリのページは表示されなくなります。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>キャンセル</AlertDialogCancel>
            <Button type="submit" form={formId} variant="destructive" onClick={() => setOpen(false)}>
              削除する
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

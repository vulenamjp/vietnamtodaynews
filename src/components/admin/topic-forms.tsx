"use client";

import { useActionState, useId, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";

import {
  createTopicAction,
  deleteTopicAction,
  mergeTopicAction,
  moveTopicAction,
  renameTopicAction,
  setTopicHiddenAction,
} from "@/app/actions/categories";
import { SmallActionForm } from "@/components/admin/category-forms";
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
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

export function CreateTopicForm({ categoryId }: { categoryId: string }) {
  const [state, action, pending] = useActionState(createTopicAction, initialFormState);
  return (
    <form action={action} className="flex flex-col gap-gutter-sm" noValidate key={state.ok ? `done-${state.message}` : "form"}>
      <input type="hidden" name="categoryId" value={categoryId} />
      <FormMessage state={state} />
      <div className="flex flex-wrap items-end gap-gutter-sm">
        <TextField id="new-topic-name" name="name" label="サブトピック名" required maxLength={30} className="min-w-0 flex-1" defaultValue={state.ok ? "" : state.values?.name} error={state.fields?.name} />
        <SubmitButton pending={pending}>追加</SubmitButton>
      </div>
    </form>
  );
}

export function RenameTopicForm({ id, name }: { id: string; name: string }) {
  const [state, action, pending] = useActionState(renameTopicAction, initialFormState);
  return (
    <form action={action} className="flex flex-col gap-gutter-xs" noValidate>
      <input type="hidden" name="id" value={id} />
      {state.message && !state.fields ? <FormMessage state={state} /> : null}
      <div className="flex flex-wrap items-end gap-gutter-sm">
        <TextField id={`topic-${id}-name`} name="name" label="名前" maxLength={30} className="min-w-0 flex-1" defaultValue={state.values?.name ?? name} error={state.fields?.name} />
        <SubmitButton pending={pending} variant="outline" className="bg-surface-lowest text-primary">
          保存
        </SubmitButton>
      </div>
    </form>
  );
}

export function TopicOrderButtons({ id, name, isFirst, isLast }: { id: string; name: string; isFirst: boolean; isLast: boolean }) {
  return (
    <div className="flex gap-gutter-xs">
      <SmallActionForm action={moveTopicAction} hidden={{ id, direction: "up" }} label={`${name}を上へ`} disabled={isFirst}>
        <ArrowUp aria-hidden="true" />
      </SmallActionForm>
      <SmallActionForm action={moveTopicAction} hidden={{ id, direction: "down" }} label={`${name}を下へ`} disabled={isLast}>
        <ArrowDown aria-hidden="true" />
      </SmallActionForm>
    </div>
  );
}

export function HideTopicButton({ id, name, hidden }: { id: string; name: string; hidden: boolean }) {
  return (
    <SmallActionForm action={setTopicHiddenAction} hidden={{ id, hidden: String(!hidden) }} label={hidden ? `${name}を表示する` : `${name}を非表示にする`}>
      {hidden ? "表示する" : "非表示にする"}
    </SmallActionForm>
  );
}

/** Merge into another topic of the same category (AC-61.03); confirmed in a dialog. */
export function MergeTopicForm({ id, name, targets }: { id: string; name: string; targets: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(mergeTopicAction, initialFormState);
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState("");
  const formId = `merge-topic-${useId()}`;
  if (targets.length === 0) return null;
  const targetName = targets.find((t) => t.id === target)?.name;
  return (
    <div className="flex flex-col gap-gutter-xs">
      <form id={formId} action={action} className="flex flex-wrap items-center gap-gutter-xs">
        <input type="hidden" name="id" value={id} />
        <NativeSelect name="targetId" value={target} onChange={(e) => setTarget(e.target.value)} aria-label={`${name}の統合先`} className="[&_select]:h-8 [&_select]:rounded-sm [&_select]:bg-surface-lowest">
          <NativeSelectOption value="">統合先を選択</NativeSelectOption>
          {targets.map((t) => (
            <NativeSelectOption key={t.id} value={t.id}>
              {t.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <Button type="button" size="sm" variant="outline" className="bg-surface-lowest" disabled={!target || pending} onClick={() => setOpen(true)}>
          {pending ? "処理中…" : "統合"}
        </Button>
      </form>
      {state.ok === false && state.message ? <FormMessage state={state} className="max-w-xs" /> : null}
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              「{name}」を「{targetName}」に統合しますか？
            </AlertDialogTitle>
            <AlertDialogDescription>「{name}」の記事（下書き・修正版を含む）はすべて「{targetName}」になり、「{name}」は一覧から削除されます。元に戻せません。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>キャンセル</AlertDialogCancel>
            <Button type="submit" form={formId} onClick={() => setOpen(false)}>
              統合する
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export function DeleteTopicButton({ id, name, used }: { id: string; name: string; used: number }) {
  if (used > 0) return <p className="font-body text-label-md text-on-surface-variant">{used}件の記事で使用中のため削除できません。</p>;
  return (
    <SmallActionForm action={deleteTopicAction} hidden={{ id }} label={`${name}を削除`} variant="destructive">
      削除
    </SmallActionForm>
  );
}

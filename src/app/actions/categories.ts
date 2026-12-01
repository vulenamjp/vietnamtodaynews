"use server";

import { refresh } from "next/cache";

import { field, toFormState, type FormState } from "@/server/actions";
import { createCategory, deleteCategory, moveCategory, setCategoryHidden, updateCategory } from "@/server/categories/categories";
import { createTopic, deleteTopic, mergeTopic, moveTopic, renameTopic, setTopicHidden } from "@/server/categories/topics";
import { getCurrentActor, getRequestContext } from "@/server/request";

/** Category management (US-60). Authorization lives in the services (PERM-24). */

async function run(work: () => void, success: string, values?: Record<string, string>): Promise<FormState> {
  try {
    work();
    refresh();
    return { ok: true, message: success };
  } catch (error) {
    return toFormState(error, values);
  }
}

export async function createCategoryAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { name: field(formData, "name"), slug: field(formData, "slug") };
  const [ctx, actor] = [await getRequestContext(), await getCurrentActor()];
  return run(() => createCategory(ctx, actor, values), `カテゴリ「${values.name}」を追加しました。`, values);
}

export async function updateCategoryAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { name: field(formData, "name"), slug: field(formData, "slug") };
  const [ctx, actor] = [await getRequestContext(), await getCurrentActor()];
  return run(() => updateCategory(ctx, actor, field(formData, "id"), values), "カテゴリを更新しました。", values);
}

export async function moveCategoryAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const direction = field(formData, "direction") === "up" ? "up" : "down";
  const [ctx, actor] = [await getRequestContext(), await getCurrentActor()];
  return run(() => moveCategory(ctx, actor, field(formData, "id"), direction), "並び順を変更しました。");
}

export async function setCategoryHiddenAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const hidden = field(formData, "hidden") === "true";
  const [ctx, actor] = [await getRequestContext(), await getCurrentActor()];
  return run(() => setCategoryHidden(ctx, actor, field(formData, "id"), hidden), hidden ? "カテゴリを非表示にしました。" : "カテゴリを表示に戻しました。");
}

export async function deleteCategoryAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const [ctx, actor] = [await getRequestContext(), await getCurrentActor()];
  return run(() => deleteCategory(ctx, actor, field(formData, "id")), "カテゴリを削除しました。");
}

// --- Sub-topics (US-61) ---------------------------------------------------

export async function createTopicAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { name: field(formData, "name") };
  const [ctx, actor] = [await getRequestContext(), await getCurrentActor()];
  return run(() => createTopic(ctx, actor, field(formData, "categoryId"), values.name), `サブトピック「${values.name.trim()}」を追加しました。`, values);
}

export async function renameTopicAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { name: field(formData, "name") };
  const [ctx, actor] = [await getRequestContext(), await getCurrentActor()];
  return run(() => renameTopic(ctx, actor, field(formData, "id"), values.name), "名前を変更しました。記事のサブトピックも更新されました。", values);
}

export async function mergeTopicAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const [ctx, actor] = [await getRequestContext(), await getCurrentActor()];
  return run(() => mergeTopic(ctx, actor, field(formData, "id"), field(formData, "targetId")), "統合しました。");
}

export async function moveTopicAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const direction = field(formData, "direction") === "up" ? "up" : "down";
  const [ctx, actor] = [await getRequestContext(), await getCurrentActor()];
  return run(() => moveTopic(ctx, actor, field(formData, "id"), direction), "並び順を変更しました。");
}

export async function setTopicHiddenAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const hidden = field(formData, "hidden") === "true";
  const [ctx, actor] = [await getRequestContext(), await getCurrentActor()];
  return run(() => setTopicHidden(ctx, actor, field(formData, "id"), hidden), hidden ? "非表示にしました。" : "表示に戻しました。");
}

export async function deleteTopicAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const [ctx, actor] = [await getRequestContext(), await getCurrentActor()];
  return run(() => deleteTopic(ctx, actor, field(formData, "id")), "削除しました。");
}
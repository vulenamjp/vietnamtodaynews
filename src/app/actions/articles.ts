"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { field, toFormState, type FormState } from "@/server/actions";
import {
  cancelRevision,
  createArticle,
  createRevision,
  deleteArticle,
  restoreArticle,
  submitForReview,
  submitRevision,
  updateArticle,
  updateRevision,
  withdrawToDraft,
  type ArticleInput,
} from "@/server/articles/articles";
import { getCurrentActor, getRequestContext } from "@/server/request";

/** Thin adapters over the article services; authorization lives in the services. */

const editorPath = (id: string, notice?: string) => `/editor/articles/${encodeURIComponent(id)}${notice ? `?notice=${notice}` : ""}`;

function readInput(formData: FormData): ArticleInput {
  return {
    title: field(formData, "title"),
    slug: formData.has("slug") ? field(formData, "slug") : undefined,
    categoryId: field(formData, "categoryId") || null,
    topic: field(formData, "topic"),
    sapo: field(formData, "sapo"),
    coverImageUrl: field(formData, "coverImageUrl") || null,
    coverImageAlt: field(formData, "coverImageAlt"),
    coverImageCaption: field(formData, "coverImageCaption"),
    keywords: field(formData, "keywords"),
    readingTimeMinutes: field(formData, "readingTimeMinutes") || null,
    body: field(formData, "body"),
  };
}

const echo = (formData: FormData) =>
  Object.fromEntries(["title", "slug", "categoryId", "topic", "sapo", "coverImageUrl", "coverImageAlt", "coverImageCaption", "keywords", "readingTimeMinutes", "body"].map((k) => [k, field(formData, k)]));

/** Create (no id), update a draft, or update the open revision (`target=revision`). */
export async function saveArticleAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = field(formData, "articleId");
  const target = field(formData, "target");
  const intent = field(formData, "intent"); // "save" | "submit"
  let createdId: string | null = null;
  try {
    const ctx = await getRequestContext();
    const actor = await getCurrentActor();
    const input = readInput(formData);
    if (!id) {
      createdId = (await createArticle(ctx, actor, input)).id;
    } else if (target === "revision") {
      await updateRevision(ctx, actor, id, input);
      if (intent === "submit") await submitRevision(ctx, actor, id);
    } else {
      await updateArticle(ctx, actor, id, input);
      if (intent === "submit") await submitForReview(ctx, actor, id);
    }
  } catch (error) {
    return toFormState(error, echo(formData));
  }
  if (createdId) redirect(editorPath(createdId, "created"));
  redirect(editorPath(id, intent === "submit" ? "submitted" : "saved"));
}

async function simple(id: string, work: () => Promise<void> | void, notice: string, after?: string): Promise<FormState> {
  try {
    await work();
  } catch (error) {
    return toFormState(error);
  }
  refresh();
  redirect(after ?? editorPath(id, notice));
}

export async function submitArticleAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = field(formData, "articleId");
  return simple(id, async () => submitForReview(await getRequestContext(), await getCurrentActor(), id), "submitted");
}

export async function withdrawArticleAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = field(formData, "articleId");
  return simple(id, async () => withdrawToDraft(await getRequestContext(), await getCurrentActor(), id), "withdrawn");
}

export async function deleteArticleAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = field(formData, "articleId");
  return simple(id, async () => void deleteArticle(await getRequestContext(), await getCurrentActor(), id), "deleted", "/editor?notice=deleted");
}

export async function restoreArticleAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = field(formData, "articleId");
  return simple(id, async () => restoreArticle(await getRequestContext(), await getCurrentActor(), id), "restored", "/admin/trash?notice=restored");
}

export async function createRevisionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = field(formData, "articleId");
  return simple(id, async () => void createRevision(await getRequestContext(), await getCurrentActor(), id), "revision-created");
}

export async function cancelRevisionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = field(formData, "articleId");
  return simple(id, async () => cancelRevision(await getRequestContext(), await getCurrentActor(), id), "revision-cancelled");
}

export async function submitRevisionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = field(formData, "articleId");
  return simple(id, async () => submitRevision(await getRequestContext(), await getCurrentActor(), id), "revision-submitted");
}

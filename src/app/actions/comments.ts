"use server";

import { refresh } from "next/cache";

import { field, toFormState, type FormState } from "@/server/actions";
import {
  deleteComment,
  deleteOwnComment,
  hideComment,
  postComment,
  reportComment,
  restoreComment,
  setCommentsClosed,
} from "@/server/comments/comments";
import { getCurrentActor, getRequestContext } from "@/server/request";

/** Comments (US-65) and moderation (US-66). Authorization lives in the services. */

async function run(work: () => string, values?: Record<string, string>): Promise<FormState> {
  try {
    const message = work();
    refresh();
    return { ok: true, message };
  } catch (error) {
    return toFormState(error, values);
  }
}

export async function postCommentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { body: field(formData, "body") };
  const [ctx, actor] = [await getRequestContext(), await getCurrentActor()];
  try {
    const posted = postComment(ctx, actor, field(formData, "articleId"), values.body);
    refresh();
    // The id lets the form reset itself after each post.
    return { ok: true, message: "コメントを投稿しました。", values: { posted: posted.id } };
  } catch (error) {
    return toFormState(error, values);
  }
}

export async function deleteOwnCommentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const [ctx, actor] = [await getRequestContext(), await getCurrentActor()];
  return run(() => {
    deleteOwnComment(ctx, actor, field(formData, "commentId"));
    return "コメントを削除しました。";
  });
}

export async function reportCommentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const [ctx, actor] = [await getRequestContext(), await getCurrentActor()];
  return run(() =>
    reportComment(ctx, actor, field(formData, "commentId"), field(formData, "reason")).duplicate
      ? "このコメントはすでに通報済みです。"
      : "通報を受け付けました。編集部で確認します。"
  );
}

export async function moderateCommentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { reason: field(formData, "reason") };
  const id = field(formData, "commentId");
  const op = field(formData, "op");
  const [ctx, actor] = [await getRequestContext(), await getCurrentActor()];
  return run(() => {
    if (op === "hide") {
      hideComment(ctx, actor, id, values.reason);
      return "コメントを非表示にしました。";
    }
    if (op === "delete") {
      deleteComment(ctx, actor, id, values.reason);
      return "コメントを削除しました。";
    }
    restoreComment(ctx, actor, id, values.reason);
    return "コメントを公開状態に戻しました（通報はクリアされました）。";
  }, values);
}

export async function setCommentsClosedAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { reason: field(formData, "reason") };
  const closed = field(formData, "closed") === "true";
  const [ctx, actor] = [await getRequestContext(), await getCurrentActor()];
  return run(() => {
    setCommentsClosed(ctx, actor, field(formData, "articleId"), closed, values.reason);
    return closed ? "コメントの受付を終了しました。" : "コメントの受付を再開しました。";
  }, values);
}

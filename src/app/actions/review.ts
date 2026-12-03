"use server";

import { redirect } from "next/navigation";

import { field, toFormState, type FormState } from "@/server/actions";
import {
  approveArticle,
  approveRevision,
  cancelRevisionSchedule,
  cancelSchedule,
  cancelUnlockWindow,
  publishArticle,
  publishRevision,
  rejectArticle,
  rejectRevision,
  scheduleArticle,
  scheduleRevision,
  setUnlockWindow,
  unpublishArticle,
  updateUnlockWindow,
} from "@/server/articles/publishing";
import { getCurrentActor, getRequestContext } from "@/server/request";
import { processIndexQueue } from "@/server/search/index-events";
import { getContentStore } from "@/server/storage";
import { parseJstInput } from "@/lib/jst";

/**
 * Review & publishing actions. Each one names the operation in `op`; the
 * services do every permission and state check (403 + audit / 409).
 */
const ops = {
  approve: (ctx, actor, id) => approveArticle(ctx, actor, id),
  reject: (ctx, actor, id, f) => rejectArticle(ctx, actor, id, field(f, "reason")),
  approveRevision: (ctx, actor, id) => approveRevision(ctx, actor, id),
  rejectRevision: (ctx, actor, id, f) => rejectRevision(ctx, actor, id, field(f, "reason")),
  publish: (ctx, actor, id) => publishArticle(ctx, actor, id),
  publishRevision: (ctx, actor, id) => publishRevision(ctx, actor, id),
  unpublish: (ctx, actor, id, f) => unpublishArticle(ctx, actor, id, field(f, "reason")),
  schedule: (ctx, actor, id, f) => scheduleArticle(ctx, actor, id, parseJstInput(field(f, "publishAt"))),
  cancelSchedule: (ctx, actor, id) => cancelSchedule(ctx, actor, id),
  scheduleRevision: (ctx, actor, id, f) => scheduleRevision(ctx, actor, id, parseJstInput(field(f, "publishAt"))),
  cancelRevisionSchedule: (ctx, actor, id) => cancelRevisionSchedule(ctx, actor, id),
  setUnlock: (ctx, actor, id, f) => void setUnlockWindow(ctx, actor, id, unlockInput(f)),
  updateUnlock: (ctx, actor, id, f) => void updateUnlockWindow(ctx, actor, id, unlockInput(f)),
  cancelUnlock: (ctx, actor, id) => cancelUnlockWindow(ctx, actor, id),
} satisfies Record<
  string,
  (ctx: Awaited<ReturnType<typeof getRequestContext>>, actor: Awaited<ReturnType<typeof getCurrentActor>>, id: string, formData: FormData) => void
>;

export type ReviewOp = keyof typeof ops;

function unlockInput(formData: FormData) {
  const duration = field(formData, "duration");
  return {
    startsAt: parseJstInput(field(formData, "startsAt")),
    duration: duration === "12h" || duration === "24h" ? duration : undefined,
    endsAt: duration === "custom" ? parseJstInput(field(formData, "endsAt")) : undefined,
  } as const;
}

export async function reviewAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const op = field(formData, "op") as ReviewOp;
  const id = field(formData, "articleId");
  const values = Object.fromEntries(["reason", "publishAt", "startsAt", "endsAt", "duration"].map((k) => [k, field(formData, k)]));
  if (!(op in ops)) return { ok: false, message: "不正な操作です。" };
  try {
    const ctx = await getRequestContext();
    ops[op](ctx, await getCurrentActor(), id, formData);
    // Make a just-published article searchable right away; the job retries if this fails (US-48).
    await processIndexQueue({ db: ctx.db, contentStore: getContentStore() }).catch((error: unknown) => console.error("[search] indexing failed", error));
  } catch (error) {
    return toFormState(error, values);
  }
  // Approve / reject send the reviewer back to the queue; everything else stays on the article.
  // Publishing from the queue's 公開待ち list also returns to the queue.
  const backToQueue = op === "approve" || op === "reject" || op === "approveRevision" || op === "rejectRevision" || field(formData, "returnTo") === "queue";
  if (backToQueue) redirect(`/review?done=${op}`);
  redirect(`/review/${encodeURIComponent(id)}?done=${op}`);
}

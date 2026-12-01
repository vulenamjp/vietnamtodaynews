"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import {
  changeRole,
  createAccount,
  deleteAccount,
  sendPasswordResetFor,
  setAccountLocked,
  updateAccount,
} from "@/server/accounts/accounts";
import { field, toFormState, type FormState } from "@/server/actions";
import { activatePlan, cancelPlan, renewPlan } from "@/server/plans/plans";
import { getCurrentActor, getRequestContext } from "@/server/request";

/**
 * Admin Server Actions. Authorization happens inside each service call
 * (403 + audit), never here: these are public endpoints like any API.
 */

/** Notices the user detail page shows after a redirect (forms that change state may unmount). */
export type AdminNotice = "updated" | "locked" | "unlocked" | "role" | "reset" | "activated" | "renewed" | "cancelled";

function backToUser(userId: string, notice: AdminNotice, anchor = ""): never {
  redirect(`/admin/users/${encodeURIComponent(userId)}?notice=${notice}${anchor}`);
}

async function run(work: () => void | Promise<void>, success: string, values?: Record<string, string>): Promise<FormState> {
  try {
    await work();
    refresh();
    return { ok: true, message: success };
  } catch (error) {
    return toFormState(error, values);
  }
}

export async function createAccountAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { email: field(formData, "email"), displayName: field(formData, "displayName"), role: field(formData, "role") };
  let createdId: string | undefined;
  const state = await run(
    async () => {
      createdId = (await createAccount(await getRequestContext(), await getCurrentActor(), values)).id;
    },
    "アカウントを作成しました。",
    values
  );
  if (createdId) redirect(`/admin/users/${createdId}?created=1`);
  return state;
}

export async function updateAccountAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { email: field(formData, "email"), displayName: field(formData, "displayName") };
  const userId = field(formData, "userId");
  const state = await run(
    async () => updateAccount(await getRequestContext(), await getCurrentActor(), userId, values),
    "アカウント情報を更新しました。",
    values
  );
  if (state.ok) backToUser(userId, "updated");
  return state;
}

export async function setLockAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const locked = field(formData, "locked") === "true";
  const userId = field(formData, "userId");
  const state = await run(
    async () => setAccountLocked(await getRequestContext(), await getCurrentActor(), userId, locked),
    locked ? "アカウントをロックしました。" : "ロックを解除しました。"
  );
  if (state.ok) backToUser(userId, locked ? "locked" : "unlocked");
  return state;
}

export async function changeRoleAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const userId = field(formData, "userId");
  const state = await run(
    async () => changeRole(await getRequestContext(), await getCurrentActor(), userId, field(formData, "role")),
    "ロールを変更しました。"
  );
  if (state.ok) backToUser(userId, "role");
  return state;
}

export async function sendResetAction(_prev: FormState, formData: FormData): Promise<FormState> {
  return run(
    async () => sendPasswordResetFor(await getRequestContext(), await getCurrentActor(), field(formData, "userId")),
    "パスワード再設定リンクを送信しました。"
  );
}

export async function deleteAccountAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (field(formData, "confirm") !== "DELETE") {
    return { ok: false, message: "確認のため DELETE と入力してください。", fields: { confirm: "DELETE と入力してください。" } };
  }
  const state = await run(
    async () => void deleteAccount(await getRequestContext(), await getCurrentActor(), field(formData, "userId")),
    "アカウントを削除しました。"
  );
  if (state.ok) redirect("/admin/users?deleted=1");
  return state;
}

export async function activatePlanAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { cycle: field(formData, "cycle"), startOn: field(formData, "startOn"), note: field(formData, "note") };
  const state = await run(
    async () => void activatePlan(await getRequestContext(), await getCurrentActor(), field(formData, "requestId"), values),
    "プランを有効化しました。",
    values
  );
  if (state.ok) backToUser(field(formData, "userId"), "activated", "#plan");
  return state;
}

export async function renewPlanAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { cycle: field(formData, "cycle"), note: field(formData, "note") };
  const userId = field(formData, "userId");
  const state = await run(
    async () => void renewPlan(await getRequestContext(), await getCurrentActor(), userId, values),
    "プランを更新しました。",
    values
  );
  if (state.ok) backToUser(userId, "renewed", "#plan");
  return state;
}

export async function cancelPlanAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { reason: field(formData, "reason") };
  const userId = field(formData, "userId");
  const state = await run(
    async () => void cancelPlan(await getRequestContext(), await getCurrentActor(), userId, values),
    "プランを解約しました。",
    values
  );
  if (state.ok) backToUser(userId, "cancelled", "#plan");
  return state;
}

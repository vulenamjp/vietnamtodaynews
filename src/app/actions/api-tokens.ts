"use server";

import { refresh } from "next/cache";

import { field, toFormState, type FormState } from "@/server/actions";
import { issueApiToken, revokeApiToken } from "@/server/api-tokens/api-tokens";
import { getCurrentActor, getRequestContext } from "@/server/request";

/** Editor API tokens (US-74). Authorization (admins only, 403 + audit) happens in the service. */

export type IssueTokenState = FormState & { token?: string };

export async function issueApiTokenAction(_prev: IssueTokenState, formData: FormData): Promise<IssueTokenState> {
  const name = field(formData, "name");
  try {
    const { token } = issueApiToken(await getRequestContext(), await getCurrentActor(), field(formData, "userId"), name);
    refresh();
    // The plain token is returned to this one response only; it is never stored or shown again.
    return { ok: true, message: "APIトークンを発行しました。この画面を離れると二度と表示されません。今すぐコピーしてください。", token };
  } catch (error) {
    return toFormState(error, { name });
  }
}

export async function revokeApiTokenAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    revokeApiToken(await getRequestContext(), await getCurrentActor(), field(formData, "tokenId"));
    refresh();
    return { ok: true, message: "トークンを無効にしました。" };
  } catch (error) {
    return toFormState(error);
  }
}

"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { updateOwnProfile } from "@/server/accounts/accounts";
import { confirmEmailChange, deleteOwnAccount, requestEmailChange } from "@/server/accounts/self-service";
import { field, toFormState, type FormState } from "@/server/actions";
import { setDigestSubscription, unsubscribeWithSignature } from "@/server/digest/digest";
import { submitPlanRequest, withdrawPlanRequest } from "@/server/plans/plans";
import { redeemPointsForPremium } from "@/server/points/points";
import { clearSessionCookie, getCurrentActor, getRequestContext } from "@/server/request";

export async function updateProfileAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    updateOwnProfile(await getRequestContext(), await getCurrentActor(), { displayName: field(formData, "displayName") });
    refresh();
    return { ok: true, message: "プロフィールを更新しました。" };
  } catch (error) {
    return toFormState(error);
  }
}

/** US-06 request, accepted only from the final confirmation screen (特商法 第12条の6). */
export async function requestPlanAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const shownPriceYen = Number(field(formData, "shownPriceYen"));
  if (field(formData, "finalConfirmation") !== "1" || !Number.isInteger(shownPriceYen) || shownPriceYen <= 0) {
    return { ok: false, message: "お申し込み内容の確認画面からお手続きください。" };
  }
  try {
    const result = submitPlanRequest(await getRequestContext(), await getCurrentActor(), field(formData, "cycle"), { shownPriceYen });
    refresh();
    return { ok: true, message: result.paymentInstructions };
  } catch (error) {
    return toFormState(error);
  }
}

/** 申込みの撤回: the member withdraws their own pending plan request. */
export async function withdrawPlanRequestAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    withdrawPlanRequest(await getRequestContext(), await getCurrentActor());
  } catch (error) {
    return toFormState(error);
  }
  // The pending request (and the button with it) is gone, so the target page shows the result.
  redirect(field(formData, "from") === "subscribe" ? "/subscribe?withdrawn=1" : "/account?withdrawn=1#plan");
}

/** US-71: exchange points for one month of premium, as confirmed on screen. */
export async function redeemPointsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    redeemPointsForPremium(await getRequestContext(), await getCurrentActor(), {
      expiresOn: field(formData, "expiresOn"),
      cost: Number(field(formData, "cost")),
    });
  } catch (error) {
    return toFormState(error);
  }
  // The balance and the plan both changed; the page shows the result.
  redirect("/account?redeemed=1#points");
}

/** US-63: step 1, send the confirmation link to the new address. */
export async function requestEmailChangeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { newEmail: field(formData, "newEmail") };
  try {
    const result = await requestEmailChange(await getRequestContext(), await getCurrentActor(), {
      currentPassword: field(formData, "currentPassword"),
      newEmail: values.newEmail,
    });
    return { ok: true, message: result.message };
  } catch (error) {
    return toFormState(error, values);
  }
}

/** US-63: step 2, a POST from the button on the confirm page (link scanners cannot consume the token). */
export async function confirmEmailChangeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const result = confirmEmailChange(await getRequestContext(), await getCurrentActor(), field(formData, "token"));
    return { ok: true, message: `メールアドレスを ${result.email} に変更しました。他の端末のログインは解除されました。` };
  } catch (error) {
    return toFormState(error);
  }
}

/** US-64: delete my account, then sign out and show the farewell page. */
export async function deleteOwnAccountAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    await deleteOwnAccount(await getRequestContext(), await getCurrentActor(), {
      password: field(formData, "password"),
      confirmed: formData.get("confirm") === "on",
    });
  } catch (error) {
    return toFormState(error);
  }
  await clearSessionCookie();
  redirect("/account/deleted");
}

/** US-67: digest on / off from the account page. */
export async function setDigestAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const subscribed = field(formData, "subscribed") === "true";
  try {
    setDigestSubscription(await getRequestContext(), await getCurrentActor(), subscribed);
    refresh();
    return { ok: true, message: subscribed ? "毎朝のニュースレターの配信を開始しました。" : "ニュースレターの配信を停止しました。" };
  } catch (error) {
    return toFormState(error);
  }
}

/** US-67: unsubscribe from the signed link in the email, without signing in. */
export async function unsubscribeDigestAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const ok = unsubscribeWithSignature(await getRequestContext(), field(formData, "u"), field(formData, "s"));
  return ok
    ? { ok: true, message: "ニュースレターの配信を停止しました。再開はマイページから行えます。" }
    : { ok: false, message: "リンクが正しくありません。メールに記載されたリンクをもう一度開いてください。" };
}
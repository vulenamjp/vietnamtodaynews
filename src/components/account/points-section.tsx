"use client";

import { useActionState, useState } from "react";

import { redeemPointsAction } from "@/app/actions/account";
import { FormMessage, initialFormState, SubmitButton } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";

export type RedeemQuoteProps = {
  cost: number;
  balance: number;
  balanceAfter: number;
  startedOn: string;
  expiresOn: string;
  extends: boolean;
};

const jpDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${y}年${m}月${d}日`;
};

/**
 * Points → one month of premium (US-71). Two steps (open → confirm), and the
 * confirmation states exactly what happens; the server refuses if any of it
 * changed in between (AC-71.08).
 */
export function RedeemPoints({ quote, disabledReason }: { quote: RedeemQuoteProps; disabledReason?: string | null }) {
  const [open, setOpen] = useState(false);
  // On success the action redirects to /account?redeemed=1#points.
  const [state, action, pending] = useActionState(redeemPointsAction, initialFormState);

  if (disabledReason) return <p className="font-body text-body-md text-on-surface-variant">{disabledReason}</p>;
  if (!open) {
    return (
      <Button type="button" className="self-start" onClick={() => setOpen(true)}>
        {quote.cost}ポイントで有料会員1か月分と交換する
      </Button>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-gutter-sm rounded-sm border border-primary/40 bg-primary/5 p-gutter-sm" id="redeem-points">
      <input type="hidden" name="expiresOn" value={quote.expiresOn} />
      <input type="hidden" name="cost" value={quote.cost} />
      <FormMessage state={state} />
      <dl className="grid gap-gutter-xs font-body text-body-md sm:grid-cols-[10rem_1fr]">
        <dt className="font-label text-label-md text-on-surface-variant">使用ポイント</dt>
        <dd className="text-foreground">
          {quote.cost}ポイント（交換後の残高：{quote.balanceAfter}ポイント）
        </dd>
        <dt className="font-label text-label-md text-on-surface-variant">ご利用期間</dt>
        <dd className="text-foreground">
          {quote.extends ? `現在のプランを延長し、${jpDate(quote.expiresOn)}まで` : `${jpDate(quote.startedOn)}から${jpDate(quote.expiresOn)}まで`}
        </dd>
        <dt className="font-label text-label-md text-on-surface-variant">お支払い</dt>
        <dd className="text-foreground">なし（自動更新もありません）</dd>
      </dl>
      <p className="font-body text-label-md text-on-surface-variant">交換後のポイントの払い戻しや、現金との交換はできません。</p>
      <div className="flex flex-wrap gap-gutter-sm">
        <SubmitButton pending={pending}>交換を確定する</SubmitButton>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
          やめる
        </Button>
      </div>
    </form>
  );
}

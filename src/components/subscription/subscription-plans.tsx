"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";

import { requestPlanAction } from "@/app/actions/account";
import { WithdrawPlanRequest } from "@/components/account/withdraw-plan-request";
import { FormMessage, initialFormState, SubmitButton } from "@/components/forms/form-parts";
import { Panel } from "@/components/news/panel";
import { Eyebrow } from "@/components/news/typography";
import { buttonVariants } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { plans, subscriptionCopy, type BillingCycle, type Plan } from "@/lib/news-data";
import { cn } from "@/lib/utils";

/**
 * Where the viewer stands, decided on the server:
 * anonymous → sign in first (AC-06.09); unverified → verify first (AC-06.08);
 * editorial → reads everything already (AC-06.11); pending / active → no new request (AC-06.07, AC-06.10).
 */
export type SubscribeViewer = "anonymous" | "unverified" | "editorial" | "eligible" | "pending" | "active";

const cycleValue: Record<BillingCycle, "monthly" | "yearly"> = { monthly: "monthly", annual: "yearly" };

function PlanAction({ viewer, cycle, paymentInstructions }: { viewer: SubscribeViewer; cycle: BillingCycle; paymentInstructions: string }) {
  if (viewer === "pending") {
    return (
      <div className="flex flex-col gap-gutter-sm">
        <FormMessage state={{ ok: true, message: `確認待ちのお申し込みがあります。${paymentInstructions}` }} />
        <WithdrawPlanRequest from="subscribe" />
      </div>
    );
  }

  const notice: Partial<Record<SubscribeViewer, React.ReactNode>> = {
    anonymous: (
      <Link href="/login?next=%2Fsubscribe" className={cn(buttonVariants(), "h-auto w-full py-gutter-sm font-label text-label-lg")}>
        ログインして申し込む
      </Link>
    ),
    unverified: (
      <p className="rounded-sm border border-border bg-surface-low p-gutter-sm font-body text-body-md">
        お申し込みの前に、メールアドレスの確認を完了してください。<Link href="/account" className="text-primary underline">マイページ</Link>から確認メールを再送できます。
      </p>
    ),
    editorial: <p className="font-body text-body-md text-on-surface-variant">編集部のアカウントは、プランなしで全記事を閲覧できます。</p>,
    active: (
      <p className="font-body text-body-md text-on-surface-variant">
        現在ご利用中のプランがあります。<Link href="/account#plan" className="text-primary underline">プランの状況を見る</Link>
      </p>
    ),
  };
  if (notice[viewer]) return <>{notice[viewer]}</>;

  // The request itself is only sent from the final confirmation screen (特商法 第12条の6).
  return (
    <div className="flex flex-col gap-gutter-sm">
      <Link href={`/subscribe/confirm?cycle=${cycleValue[cycle]}`} className={cn(buttonVariants(), "h-auto w-full py-gutter-sm font-label text-label-lg")}>
        お申し込み内容を確認する（{subscriptionCopy.billing[cycle]}）
      </Link>
      <p className="font-body text-label-md text-on-surface-variant">次の画面でお支払い金額と条件をご確認いただいてから、お申し込みが確定します。オンライン決済はありません。</p>
    </div>
  );
}

/** Final confirmation screen's submit (US-06 request). */
export function ConfirmPlanForm({ cycle, shownPriceYen, paymentInstructions }: { cycle: "monthly" | "yearly"; shownPriceYen: number; paymentInstructions: string }) {
  const [state, action, pending] = useActionState(requestPlanAction, initialFormState);
  if (state.ok) {
    return <FormMessage state={{ ok: true, message: `お申し込みを受け付けました（確認待ち）。${state.message || paymentInstructions}` }} />;
  }
  return (
    <form action={action} className="flex flex-col gap-gutter-sm">
      <input type="hidden" name="cycle" value={cycle} />
      <input type="hidden" name="shownPriceYen" value={shownPriceYen} />
      <input type="hidden" name="finalConfirmation" value="1" />
      <FormMessage state={state} />
      <SubmitButton pending={pending} className="w-full">
        上記の内容で申し込む（{shownPriceYen.toLocaleString("ja-JP")}円・お支払いは銀行振込）
      </SubmitButton>
    </form>
  );
}

function PlanCard({ plan, cycle, children }: { plan: Plan; cycle: BillingCycle; children: React.ReactNode }) {
  return (
    <Panel className="mx-auto h-full w-full max-w-md gap-gutter-md border-2 border-primary p-gutter-lg">
      <div className="flex flex-col gap-gutter-xs">
        <Eyebrow>{plan.eyebrow}</Eyebrow>
        <h2 className="font-headline text-headline-md text-foreground">{plan.name}</h2>
      </div>

      <div className="flex items-baseline gap-gutter-xs border-b border-border pb-gutter-md">
        <span className="font-display text-display-lg-mobile tabular-nums text-primary lg:text-display-lg">¥{plan.price[cycle]}</span>
        <span className="font-body text-body-md text-on-surface-variant">{plan.suffix}</span>
      </div>

      <ul className="flex flex-1 flex-col gap-gutter-sm font-body text-body-md text-foreground">
        {plan.features.map((feature) => (
          <li key={feature} className="flex items-start gap-gutter-xs">
            <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
            <span>{feature}</span>
          </li>
        ))}
      </ul>
      {children}
    </Panel>
  );
}

/** Billing-cycle switch and the individual plan (DEC-07), with the request flow (US-06). */
export function SubscriptionPlans({ viewer, paymentInstructions }: { viewer: SubscribeViewer; paymentInstructions: string }) {
  const [cycle, setCycle] = useState<BillingCycle>("monthly");
  const plan = plans[0];

  return (
    <div className="flex flex-col gap-gutter-xl">
      <div className="flex flex-col items-center gap-gutter-md text-center">
        <span className="inline-flex items-center rounded-sm border border-border bg-surface-low px-gutter-sm py-gutter-xs font-label text-label-md text-primary">
          {subscriptionCopy.badge}
        </span>
        <h1 className="font-display text-display-lg-mobile text-balance text-foreground lg:text-display-lg">{subscriptionCopy.title}</h1>
        <p className="max-w-prose font-body text-body-md text-pretty text-on-surface-variant lg:text-body-lg">{subscriptionCopy.lead}</p>

        <Tabs value={cycle} onValueChange={(value) => setCycle(value as BillingCycle)}>
          <TabsList className="grid h-auto w-full grid-cols-2 gap-gutter-xs rounded-sm border border-border bg-surface-lowest p-gutter-xs lg:inline-grid lg:w-auto">
            {(["monthly", "annual"] as const).map((value) => (
              <TabsTrigger
                key={value}
                value={value}
                className="h-auto rounded-sm px-gutter-md py-gutter-xs font-label text-label-md text-on-surface-variant shadow-none data-active:bg-primary data-active:text-primary-foreground"
              >
                {subscriptionCopy.billing[value]}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      <section aria-label="料金プラン">
        <PlanCard plan={plan} cycle={cycle}>
          <PlanAction viewer={viewer} cycle={cycle} paymentInstructions={paymentInstructions} />
        </PlanCard>
      </section>
    </div>
  );
}

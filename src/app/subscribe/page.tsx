import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";

import { FormMessage } from "@/components/forms/form-parts";
import { MinimalHeader } from "@/components/layout/minimal-header";
import { HeaderAccountMenu, LoginLink } from "@/components/layout/header-account";
import { getHeaderAccount } from "@/components/layout/site-header";
import { SiteFrame } from "@/components/layout/site-frame";
import { Panel } from "@/components/news/panel";
import { SubscriptionPlans } from "@/components/subscription/subscription-plans";
import { subscriptionCopy } from "@/lib/news-data";
import { getConfig } from "@/server/config";
import { freeForMembers } from "@/server/reading/reading";
import { getPointsView } from "@/server/points/points";
import { getCurrentActor, getRequestContext } from "@/server/request";

import { subscribeViewerState } from "./viewer";

export const metadata: Metadata = {
  title: "電子版の購読",
  description: "電子版スタンダード（月額・年額）のお申し込み。",
};

export default async function SubscribePage({ searchParams }: PageProps<"/subscribe">) {
  // ACCESS_MODE=members: nothing is for sale; send readers to free sign-up (or their account page).
  if (freeForMembers(getConfig())) redirect((await getCurrentActor()).kind === "user" ? "/account#plan" : "/register");
  const [viewer, account, params] = await Promise.all([subscribeViewerState(), getHeaderAccount(), searchParams]);
  const withdrawn = params.withdrawn === "1" && viewer === "eligible";
  // US-71: a member with enough points is told they can use them instead of paying.
  const actor = await getCurrentActor();
  const points = actor.kind === "user" && actor.user.role === "member" ? getPointsView(await getRequestContext(), actor.user.id) : null;
  const canRedeem = !!points && points.balance >= points.perMonth && viewer !== "unverified";

  return (
    <SiteFrame
      ticker={null}
      footer="minimal"
      header={<MinimalHeader right={account ? <HeaderAccountMenu account={account} /> : <LoginLink />} />}
    >
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-gutter-xl px-page-margin py-gutter-lg lg:py-section">
        {withdrawn ? <FormMessage state={{ ok: true, message: "お申し込みを取り消しました。改めてお申し込みいただくこともできます。" }} /> : null}
        {canRedeem ? (
          <p role="note" className="rounded-sm border border-primary/40 bg-primary/5 p-gutter-sm font-body text-body-md text-foreground">
            {points!.balance}ポイントをお持ちです。{points!.perMonth}ポイントで有料会員1か月分と交換できます（お支払いは不要です）。{" "}
            <Link href="/account#points" className="font-label text-label-lg text-primary hover:underline">
              マイページでポイントを使う
            </Link>
          </p>
        ) : null}
        <SubscriptionPlans viewer={viewer} paymentInstructions={getConfig().plans.paymentInstructions} />

        <Panel className="flex-row flex-wrap items-center justify-between gap-gutter-md bg-surface-low">
          <div className="flex items-center gap-gutter-sm">
            <ShieldCheck className="size-5 shrink-0 text-primary" aria-hidden="true" />
            <span className="font-body text-body-md text-foreground">{subscriptionCopy.trust}</span>
          </div>
          <span className="font-body text-label-md text-on-surface-variant">
            お申し込みの前に
            <Link href="/legal/terms" className="text-primary hover:underline">利用規約</Link>・
            <Link href="/legal/tokushoho" className="text-primary hover:underline">特定商取引法に基づく表記</Link>
            をご確認ください。
          </span>
        </Panel>
      </main>
    </SiteFrame>
  );
}

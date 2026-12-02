import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { WithdrawPlanRequest } from "@/components/account/withdraw-plan-request";
import { FormMessage } from "@/components/forms/form-parts";
import { HeaderAccountMenu, LoginLink } from "@/components/layout/header-account";
import { MinimalHeader } from "@/components/layout/minimal-header";
import { SiteFrame } from "@/components/layout/site-frame";
import { getHeaderAccount } from "@/components/layout/site-header";
import { LegalText } from "@/components/legal/legal-page";
import { Panel } from "@/components/news/panel";
import { ConfirmPlanForm } from "@/components/subscription/subscription-plans";
import { orderConfirmationRows } from "@/content/legal/documents";
import { openPlaceholders } from "@/content/legal/placeholders";
import { parseRequestCycle, planPrice } from "@/lib/plan-pricing";
import { getConfig } from "@/server/config";
import { freeForMembers } from "@/server/reading/reading";
import { requirePageUser } from "@/server/request";

import { subscribeViewerState } from "../viewer";

export const metadata: Metadata = { title: "お申し込み内容の確認", robots: { index: false } };

/**
 * Final confirmation screen (最終確認画面, 特定商取引法 第12条の6).
 * Everything the member agrees to is on this one screen next to the button
 * that places the request: plan and period, total amount, payment method and
 * deadline, when the plan starts, renewal, withdrawal and cancellation.
 */
export default async function ConfirmSubscriptionPage({ searchParams }: PageProps<"/subscribe/confirm">) {
  const cycle = parseRequestCycle((await searchParams).cycle);
  // ACCESS_MODE=members: no plan requests; /subscribe sends the reader on.
  if (!cycle || freeForMembers(getConfig())) redirect("/subscribe");
  // Sign-in, forced password change and the terms re-consent gate (a request is a new contract).
  await requirePageUser(`/subscribe/confirm?cycle=${cycle}`);
  const viewer = await subscribeViewerState();
  // Unverified, editorial and active viewers get their explanation on /subscribe.
  if (viewer !== "eligible" && viewer !== "pending") redirect("/subscribe");

  const account = await getHeaderAccount();
  const frame = (step: 2 | 3, children: React.ReactNode) => (
    <SiteFrame ticker={null} footer="minimal" header={<MinimalHeader right={account ? <HeaderAccountMenu account={account} /> : <LoginLink />} />}>
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-gutter-lg px-page-margin py-gutter-lg">
        <ol aria-label="お申し込みの手順" className="flex gap-gutter-sm font-label text-label-md text-on-surface-variant">
          {["プラン選択", "内容の確認", "お申し込み完了"].map((label, i) => (
            <li key={label} aria-current={i + 1 === step ? "step" : undefined} className={i + 1 === step ? "font-semibold text-primary" : undefined}>
              {i + 1}. {label}
            </li>
          ))}
        </ol>
        {children}
      </main>
    </SiteFrame>
  );

  // Step 3: shown right after the request (the action refreshes this page) and on any later visit while it is pending.
  if (viewer === "pending") {
    return frame(
      3,
      <>
        <h1 className="font-headline text-headline-lg text-foreground">お申し込みを受け付けました</h1>
        <FormMessage state={{ ok: true, message: `確認待ちのお申し込みがあります。${getConfig().plans.paymentInstructions}` }} />
        <WithdrawPlanRequest from="subscribe" />
        <Link href="/account#plan" className="self-start font-label text-label-lg text-primary hover:underline">
          プランの状況を見る
        </Link>
      </>
    );
  }

  const price = planPrice(cycle);
  const rows = orderConfirmationRows(cycle);
  const draft = openPlaceholders().length > 0;

  return frame(
    2,
    <>
        <header className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-lg text-foreground">お申し込み内容の確認</h1>
          <p className="font-body text-body-md text-on-surface-variant">以下の内容をご確認ください。下のボタンを押すとお申し込みが確定します。</p>
        </header>

        {draft ? (
          <div role="note" className="rounded-sm border border-amber-300 bg-amber-50 p-gutter-sm font-body text-label-md text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
            <strong>草案：</strong>ハイライト部分は未確定です（src/content/legal/company.ts）。本番公開前に記入と法務確認が必要です。
          </div>
        ) : null}

        <Panel className="gap-gutter-md p-gutter-md">
          <div className="flex flex-wrap items-baseline justify-between gap-gutter-sm border-b border-border pb-gutter-sm">
            <span className="font-title text-title-lg text-foreground">
              {price.planName}（{price.cycleLabel}）
            </span>
            <span className="font-display text-headline-lg tabular-nums text-primary" data-testid="confirm-total">
              {price.totalYen.toLocaleString("ja-JP")}円<span className="font-body text-body-md text-on-surface-variant">（税込）</span>
            </span>
          </div>
          <dl className="grid grid-cols-1 gap-x-gutter-md gap-y-gutter-sm font-body text-body-md sm:grid-cols-[10rem_1fr]">
            {rows.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="font-label text-label-md text-on-surface-variant sm:pt-0.5">{label}</dt>
                <dd className="text-foreground">
                  <LegalText value={value} />
                </dd>
              </div>
            ))}
          </dl>
        </Panel>

        <p className="font-body text-label-md text-on-surface-variant">
          お申し込みの前に
          <Link href="/legal/terms" className="text-primary hover:underline" target="_blank">
            利用規約
          </Link>
          をご確認ください。販売条件の詳細は
          <Link href="/legal/tokushoho" className="text-primary hover:underline" target="_blank">
            特定商取引法に基づく表記
          </Link>
          をご覧ください。
        </p>

        <ConfirmPlanForm cycle={cycle} shownPriceYen={price.totalYen} paymentInstructions={getConfig().plans.paymentInstructions} />
        <Link href="/subscribe" className="self-center font-label text-label-lg text-primary hover:underline">
          プランの選択に戻る
        </Link>
    </>
  );
}

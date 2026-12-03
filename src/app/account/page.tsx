import type { Metadata } from "next";
import Link from "next/link";

import { AccountShell, Section } from "@/components/account/account-shell";
import { PlanSummary } from "@/components/account/plan-status";
import { RedeemPoints } from "@/components/account/points-section";
import { ProfileForm } from "@/components/account/profile-form";
import { ChangeEmailForm, DigestForm } from "@/components/account/self-service-forms";
import { isSubscribed } from "@/server/digest/digest";
import { ResendVerificationForm } from "@/components/auth/auth-forms";
import { FormMessage } from "@/components/forms/form-parts";
import { roleLabels } from "@/server/accounts/permissions";
import { getConfig } from "@/server/config";
import { getMyPlan } from "@/server/plans/plans";
import { getPointsView, getRedemptionQuote, pointsReasonLabels } from "@/server/points/points";
import { freeForMembers } from "@/server/reading/reading";
import { formatJst } from "@/lib/jst";
import { getRequestContext, requirePageUser } from "@/server/request";

export const metadata: Metadata = { title: "マイページ", robots: { index: false } };

export default async function AccountPage({ searchParams }: PageProps<"/account">) {
  const actor = await requirePageUser("/account");
  const { withdrawn, redeemed, passwordChanged } = await searchParams;
  const { user } = actor;
  const isMember = user.role === "member";
  const ctx = await getRequestContext();
  const plan = isMember ? getMyPlan(ctx, actor) : null;
  const free = freeForMembers(ctx.config);
  const digest = isSubscribed(ctx.db, user.id);
  const points = isMember ? getPointsView(ctx, user.id) : null;
  const redeemQuote = points ? getRedemptionQuote(ctx, user.id) : null;
  const redeemBlocked = !points
    ? null
    : !user.emailVerifiedAt
      ? "ポイントのご利用には、メールアドレスの確認が必要です。"
      : points.balance < points.perMonth
        ? `有料会員1か月分との交換には${points.perMonth}ポイントが必要です（あと${points.perMonth - points.balance}ポイント）。`
        : null;

  return (
    <AccountShell active="/account" title="マイページ">
      {passwordChanged === "1" ? (
        <FormMessage state={{ ok: true, message: "パスワードを変更しました。他の端末のログインは解除されました。" }} />
      ) : null}
      <Section title="アカウント情報">
        <dl className="grid gap-gutter-xs font-body text-body-md sm:grid-cols-[10rem_1fr]">
          <dt className="font-label text-label-md text-on-surface-variant">メールアドレス</dt>
          <dd className="break-all text-foreground">{user.email}</dd>
          <dt className="font-label text-label-md text-on-surface-variant">ロール</dt>
          <dd className="text-foreground">{roleLabels[user.role]}</dd>
          <dt className="font-label text-label-md text-on-surface-variant">メール確認</dt>
          <dd className="text-foreground">{user.emailVerifiedAt ? "確認済み" : "未確認"}</dd>
        </dl>
        {user.emailVerifiedAt ? null : (
          <div className="flex flex-col gap-gutter-sm rounded-sm border border-border bg-surface-low p-gutter-sm">
            <p className="font-body text-body-md text-foreground">
              {free
                ? "メールアドレスの確認が完了していません。確認が済むと、すべての記事を全文でお読みいただけます。"
                : "メールアドレスの確認が完了していません。プランのお申し込みには確認が必要です。"}
            </p>
            <ResendVerificationForm />
          </div>
        )}
        <ProfileForm displayName={user.displayName ?? ""} />
      </Section>

      <Section title="メールアドレスの変更" id="email">
        <p className="font-body text-body-md text-on-surface-variant">
          新しいメールアドレスに確認メールをお送りします。メール内のリンクを開くまで、現在のアドレスが使われます。
        </p>
        <ChangeEmailForm />
      </Section>

      {plan && free && plan.status === "none" ? (
        // ACCESS_MODE=members: nothing to buy, so no plan section and no purchase button.
        <Section title="記事の閲覧" id="plan">
          <p className="font-body text-body-md text-on-surface-variant">
            {user.emailVerifiedAt ? "現在、会員の方はすべての記事を無料で全文閲覧できます。" : "メールアドレスの確認が済むと、すべての記事を無料で全文閲覧できます。"}
          </p>
        </Section>
      ) : plan ? (
        <Section title="ご利用中のプラン" id="plan">
          {withdrawn === "1" && plan.status !== "pending" ? <FormMessage state={{ ok: true, message: "お申し込みを取り消しました。" }} /> : null}
          <PlanSummary plan={plan} paymentInstructions={getConfig().plans.paymentInstructions} />
        </Section>
      ) : (
        <Section title="記事の閲覧">
          <p className="font-body text-body-md text-on-surface-variant">編集部のアカウントは、すべての記事を全文で閲覧できます。</p>
        </Section>
      )}

      {points && redeemQuote ? (
        <Section title="ポイント" id="points">
          {redeemed === "1" ? <FormMessage state={{ ok: true, message: "ポイントを有料会員1か月分と交換しました。ご利用中のプランをご確認ください。" }} /> : null}
          <p className="font-body text-body-md text-foreground">
            保有ポイント：<strong className="font-headline text-title-lg">{points.balance}</strong> ポイント
          </p>
          <p className="font-body text-body-md text-on-surface-variant">{points.perMonth}ポイントで有料会員1か月分と交換できます（お支払いは不要です）。</p>
          <RedeemPoints quote={redeemQuote} disabledReason={redeemBlocked} />
          {points.history.length ? (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse font-body text-body-md">
                <caption className="sr-only">ポイント履歴（最新20件）</caption>
                <thead>
                  <tr className="border-b border-border text-left font-label text-label-md text-on-surface-variant">
                    <th scope="col" className="py-gutter-xs pr-gutter-sm">日時</th>
                    <th scope="col" className="py-gutter-xs pr-gutter-sm">内容</th>
                    <th scope="col" className="py-gutter-xs pr-gutter-sm text-right">ポイント</th>
                    <th scope="col" className="py-gutter-xs text-right">残高</th>
                  </tr>
                </thead>
                <tbody>
                  {points.history.map((row, i) => (
                    <tr key={i} className="border-b border-border last:border-b-0">
                      <td className="py-gutter-xs pr-gutter-sm whitespace-nowrap">{formatJst(row.at)}</td>
                      <td className="py-gutter-xs pr-gutter-sm">
                        {pointsReasonLabels[row.reason]}
                        {row.note ? <span className="block text-label-md text-on-surface-variant">{row.note.replace("→", " → ")}</span> : null}
                      </td>
                      <td className="py-gutter-xs pr-gutter-sm text-right">{row.delta > 0 ? `+${row.delta}` : row.delta}</td>
                      <td className="py-gutter-xs text-right">{row.balanceAfter}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </Section>
      ) : null}

      <Section title="ニュースレター" id="digest">
        <p className="font-body text-body-md text-on-surface-variant">
          毎朝7時に、前日に公開された記事の見出しをメールでお届けします（見出し・リード文・リンクのみ）。
        </p>
        {user.emailVerifiedAt || digest ? (
          <DigestForm subscribed={digest} />
        ) : (
          <p className="font-body text-body-md text-foreground">受け取るには、先にメールアドレスの確認を完了してください。</p>
        )}
      </Section>

      {isMember ? (
        <Section title="退会">
          <p className="font-body text-body-md text-on-surface-variant">
            アカウントを削除して退会します。{" "}
            <Link href="/account/delete" className="font-label text-label-lg text-destructive underline underline-offset-4">
              退会手続きへ
            </Link>
          </p>
        </Section>
      ) : null}
    </AccountShell>
  );
}

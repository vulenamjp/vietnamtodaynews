import type { Metadata } from "next";

import { AccountShell, Section } from "@/components/account/account-shell";
import { DeleteAccountForm } from "@/components/account/self-service-forms";
import { getMyPlan } from "@/server/plans/plans";
import { getPointsView } from "@/server/points/points";
import { getRequestContext, requirePageUser } from "@/server/request";

export const metadata: Metadata = { title: "退会", robots: { index: false } };

export default async function DeleteAccountPage() {
  const actor = await requirePageUser("/account/delete");
  if (actor.user.role !== "member") {
    return (
      <AccountShell active="/account" title="退会">
        <Section title="編集部のアカウント">
          <p className="font-body text-body-md text-on-surface-variant">
            編集部のアカウントはご自身で削除できません。削除が必要な場合は管理者にご依頼ください。
          </p>
        </Section>
      </AccountShell>
    );
  }
  const ctx = await getRequestContext();
  const plan = getMyPlan(ctx, actor);
  const points = getPointsView(ctx, actor.user.id);

  return (
    <AccountShell active="/account" title="退会">
      <Section title="退会する前にご確認ください">
        <ul className="list-disc space-y-gutter-xs pl-gutter-md font-body text-body-md text-foreground">
          <li>退会すると、このアカウントではログインできなくなります。</li>
          <li>保存した記事の一覧は削除されます。</li>
          <li>審査中のプランのお申し込みは取り下げられます。</li>
          <li>同じメールアドレスで、あらためて会員登録することができます（新規登録特典のポイントは、同じメールアドレスには再度付与されません）。</li>
        </ul>
        {plan.status === "active" && plan.expiresOn ? (
          // ASM-08: no automatic refund of the remaining period.
          <p role="note" className="rounded-sm border border-destructive/40 bg-destructive/5 p-gutter-sm font-body text-body-md text-destructive">
            ご利用中のプランは {plan.expiresOn} まで有効ですが、退会すると残りの期間はご利用いただけなくなります。残りの期間分の返金は行っておりません。
          </p>
        ) : null}
        {points.balance > 0 ? (
          // AC-71.12 / ASM-16: points are forfeited and cannot be restored.
          <p role="note" className="rounded-sm border border-destructive/40 bg-destructive/5 p-gutter-sm font-body text-body-md text-destructive">
            保有している {points.balance} ポイントは、退会すると失効し、元に戻すことはできません。
          </p>
        ) : null}
        <DeleteAccountForm />
      </Section>
    </AccountShell>
  );
}

import Link from "next/link";

import { WithdrawPlanRequest } from "@/components/account/withdraw-plan-request";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Plain data shape of `PlanView` (server type restated so client and server components can share it). */
export type PlanViewData = {
  status: "none" | "pending" | "active" | "expired" | "cancelled";
  cycle: "monthly" | "yearly" | null;
  startedOn: string | null;
  expiresOn: string | null;
  cancelledOn: string | null;
  cancelReason: string | null;
  note: string | null;
  pendingRequest: { id: string; cycle: "monthly" | "yearly"; createdAt: Date } | null;
  daysRemaining: number | null;
  renewalReminder: boolean;
};

export const planStatusText: Record<PlanViewData["status"], string> = {
  none: "プランなし",
  pending: "確認待ち",
  active: "有効",
  expired: "期限切れ",
  cancelled: "解約済み",
};
export const planCycleText = { monthly: "月額", yearly: "年額" } as const;

const statusTone: Record<PlanViewData["status"], string> = {
  none: "border-border bg-surface-low text-on-surface-variant",
  pending: "border-premium/40 bg-premium/10 text-premium",
  active: "border-market-up/40 bg-market-up/10 text-market-up",
  expired: "border-destructive/40 bg-destructive/10 text-destructive",
  cancelled: "border-border bg-surface-high text-on-surface-variant",
};

export function PlanStatusBadge({ status }: { status: PlanViewData["status"] }) {
  return (
    <Badge variant="outline" className={cn("rounded-sm font-label text-label-md", statusTone[status])}>
      {planStatusText[status]}
    </Badge>
  );
}

export function formatJstDate(date: string | null) {
  if (!date) return "—";
  const [y, m, d] = date.split("-").map(Number);
  return `${y}年${m}月${d}日`;
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 border-b border-border py-gutter-sm last:border-b-0 sm:flex-row sm:items-center sm:justify-between">
      <dt className="font-label text-label-md text-on-surface-variant">{label}</dt>
      <dd className="font-body text-body-md text-foreground">{value}</dd>
    </div>
  );
}

/**
 * Plan summary (US-05): cycle, start, expiry and status, plus the call to
 * action that fits the state — subscribe, wait, or renew.
 */
export function PlanSummary({ plan, paymentInstructions, showActions = true }: { plan: PlanViewData; paymentInstructions?: string; showActions?: boolean }) {
  return (
    <div className="flex flex-col gap-gutter-md">
      <dl className="flex flex-col">
        <Row label="ステータス" value={<PlanStatusBadge status={plan.status} />} />
        {plan.status === "none" ? null : (
          <>
            <Row label="プラン" value={`電子版スタンダード（${plan.cycle ? planCycleText[plan.cycle] : "—"}）`} />
            {plan.status === "pending" ? (
              <Row label="有効期間" value="有効化前（お支払い確認後に開始）" />
            ) : (
              <>
                <Row label="開始日" value={formatJstDate(plan.startedOn)} />
                <Row label="有効期限" value={formatJstDate(plan.expiresOn)} />
              </>
            )}
            {plan.status === "cancelled" ? <Row label="解約日" value={formatJstDate(plan.cancelledOn)} /> : null}
            {plan.daysRemaining !== null ? <Row label="残り日数" value={`${plan.daysRemaining}日`} /> : null}
          </>
        )}
      </dl>

      {plan.status === "pending" && paymentInstructions ? (
        <p className="rounded-sm border border-border bg-surface-low p-gutter-sm font-body text-body-md text-foreground">{paymentInstructions}</p>
      ) : null}
      {showActions && plan.status === "pending" ? <WithdrawPlanRequest /> : null}

      {showActions && plan.status === "none" ? (
        <Link href="/subscribe" className={cn(buttonVariants(), "self-start")}>
          電子版を購読する
        </Link>
      ) : null}
      {showActions && (plan.status === "expired" || plan.status === "cancelled") ? (
        <Link href="/subscribe" className={cn(buttonVariants(), "self-start")}>
          プランを更新する
        </Link>
      ) : null}
    </div>
  );
}

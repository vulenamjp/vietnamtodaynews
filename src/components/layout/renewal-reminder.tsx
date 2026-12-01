import Link from "next/link";
import { CalendarClock } from "lucide-react";

import { formatJstDate } from "@/components/account/plan-status";
import { getPlanView } from "@/server/plans/plans";
import { getCurrentActor, getRequestContext } from "@/server/request";

/**
 * Site-wide renewal reminder (AC-05.07/08): shown to a member whose plan
 * expires within RENEWAL_REMINDER_DAYS (default 7, inclusive).
 */
export async function RenewalReminder() {
  const actor = await getCurrentActor();
  if (actor.kind === "anonymous" || actor.user.role !== "member") return null;
  const plan = getPlanView(await getRequestContext(), actor.user.id);
  if (!plan.renewalReminder) return null;

  return (
    <div role="status" className="border-b border-premium/30 bg-premium/10">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-gutter-md gap-y-gutter-xs px-page-margin py-gutter-sm">
        <CalendarClock className="size-5 shrink-0 text-premium" aria-hidden="true" />
        <p className="flex-1 font-body text-body-md text-foreground">
          ご利用中のプランは {formatJstDate(plan.expiresOn)} に有効期限を迎えます（残り{plan.daysRemaining}日）。
          継続をご希望の場合はお手続きください。
        </p>
        <Link href="/account#plan" className="font-label text-label-lg text-premium hover:underline">
          プランを確認する
        </Link>
      </div>
    </div>
  );
}

import Link from "next/link";
import { FileText } from "lucide-react";

import { needsTermsConsent } from "@/server/auth/terms";
import { getCurrentActor } from "@/server/request";

/**
 * Site-wide notice for a member who has not accepted the current terms.
 * Public pages (home, articles) do not redirect, so reading is never blocked;
 * member pages do (requirePageUser → /terms/accept).
 */
export async function TermsReminder() {
  const actor = await getCurrentActor();
  if (actor.kind === "anonymous" || !needsTermsConsent(actor.user)) return null;

  return (
    <div role="status" className="border-b border-primary/30 bg-primary/5">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-gutter-md gap-y-gutter-xs px-page-margin py-gutter-sm">
        <FileText className="size-5 shrink-0 text-primary" aria-hidden="true" />
        <p className="flex-1 font-body text-body-md text-foreground">利用規約・個人情報保護方針への同意をお願いします。新しいお申し込みやマイページのご利用には同意が必要です。</p>
        <Link href="/terms/accept" className="font-label text-label-lg text-primary hover:underline">
          内容を確認して同意する
        </Link>
      </div>
    </div>
  );
}

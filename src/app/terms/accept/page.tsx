import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AcceptTermsForm } from "@/components/auth/auth-forms";
import { AuthShell } from "@/components/auth/auth-shell";
import { TERMS_CHANGES } from "@/content/legal/company";
import { needsTermsConsent } from "@/server/auth/terms";
import { getCurrentActor, safeNextPath } from "@/server/request";

export const metadata: Metadata = { title: "利用規約改定への同意", robots: { index: false } };

/**
 * Re-consent screen. Member pages redirect here while the member's recorded
 * terms version is not the current one (src/server/request.ts). Reading
 * already-paid content, signing out and leaving (退会) stay possible.
 */
export default async function AcceptTermsPage({ searchParams }: PageProps<"/terms/accept">) {
  const next = safeNextPath((await searchParams).next, "/account");
  const actor = await getCurrentActor();
  if (actor.kind === "anonymous") redirect(`/login?next=${encodeURIComponent(`/terms/accept?next=${encodeURIComponent(next)}`)}`);
  if (!needsTermsConsent(actor.user)) redirect(next);
  const firstTime = !actor.user.termsVersion;

  return (
    <AuthShell
      hideTermsReminder
      title={firstTime ? "利用規約・個人情報保護方針への同意" : "利用規約・個人情報保護方針の改定"}
      description={
        firstTime
          ? "引き続きご利用いただくには、利用規約と個人情報保護方針への同意をお願いします。"
          : "利用規約・個人情報保護方針を改定しました。引き続きご利用いただくには、改定後の内容への同意をお願いします。"
      }
      footer={
        <p className="text-center font-body text-label-md text-on-surface-variant">
          同意いただけない場合も、ご契約中のプランで記事は引き続きお読みいただけます。新しいお申し込みやマイページのご利用には同意が必要です。
          退会をご希望の場合は
          <Link href="/account/delete" className="text-primary hover:underline">
            こちら
          </Link>
          。
        </p>
      }
    >
      {!firstTime && TERMS_CHANGES.length ? (
        <section aria-label="主な変更点" className="flex flex-col gap-gutter-xs rounded-sm border border-border bg-surface-low p-gutter-sm">
          <h2 className="font-label text-label-lg text-foreground">主な変更点</h2>
          <ul className="flex list-disc flex-col gap-1 pl-5 font-body text-body-md text-foreground">
            {TERMS_CHANGES.map((change) => (
              <li key={change}>{change}</li>
            ))}
          </ul>
        </section>
      ) : null}
      <AcceptTermsForm next={next} />
    </AuthShell>
  );
}

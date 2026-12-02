import Link from "next/link";
import { Lock } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type PaywallCta = "register" | "verify" | "signup" | "subscribe" | "renew";

const copy: Record<PaywallCta, { title: string; body: string }> = {
  // ACCESS_MODE=members: reading is free for every member with a verified email.
  register: { title: "続きは会員登録（無料）でお読みいただけます", body: "メールアドレスで無料会員登録すると、すべての記事を全文でお読みいただけます。" },
  verify: { title: "メールアドレスの確認が必要です", body: "登録時にお送りした確認メールのリンクを開くと、すべての記事を全文でお読みいただけます。" },
  signup: { title: "この記事は会員限定です", body: "続きは電子版スタンダードのご契約者がお読みいただけます。" },
  subscribe: { title: "この記事は会員限定です", body: "電子版スタンダードをお申し込みいただくと、すべての記事を全文でお読みいただけます。" },
  // AC-47.07: a member whose plan ended is invited to renew, not to sign up.
  renew: { title: "プランの有効期限後に公開された記事です", body: "プランを更新すると、この記事を含むすべての記事を再び全文でお読みいただけます。" },
};

/**
 * Shown after the preview for readers without full rights (US-40). The
 * blurred fade is decorative only: the rest of the text is not in the page.
 */
export function Paywall({ cta = "signup", loginHref = "/login", className }: { cta?: PaywallCta; loginHref?: string; className?: string }) {
  const text = copy[cta];
  return (
    <div className={cn("article-paywall relative", className)} data-cta={cta}>
      <div aria-hidden="true" className="paywall-blur pointer-events-none absolute inset-x-0 -top-24 h-24 bg-gradient-to-b from-transparent to-card backdrop-blur-[1px]" />
      <div className="flex flex-col items-center gap-gutter-sm rounded-sm border border-border bg-surface-low p-gutter-lg text-center">
        <Lock className="size-6 text-premium" aria-hidden="true" />
        <p className="font-title text-title-lg text-foreground">{text.title}</p>
        <p className="max-w-md font-body text-body-md text-on-surface-variant">{text.body}</p>
        <div className="flex flex-wrap justify-center gap-gutter-sm">
          {cta === "register" ? (
            <Link href="/register" className={buttonVariants()}>
              無料会員登録
            </Link>
          ) : cta === "verify" ? (
            <Link href="/account" className={buttonVariants()}>
              確認メールを再送する
            </Link>
          ) : (
            <Link href="/subscribe" className={buttonVariants()}>
              {cta === "renew" ? "プランを更新する" : "電子版を購読する"}
            </Link>
          )}
          {cta === "signup" || cta === "register" ? (
            <Link href={loginHref} className={cn(buttonVariants({ variant: "outline" }), "bg-surface-lowest")}>
              ログイン
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  );
}

import Link from "next/link";
import { Search } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { HeaderAccountMenu, LoginLink, type HeaderAccountInfo } from "@/components/layout/header-account";
import { NavLinks, type NavItem } from "@/components/layout/nav-links";
import { MobileNavSheet } from "@/components/layout/mobile-nav-sheet";
import { ScrollRow } from "@/components/layout/scroll-row";
import { siteName } from "@/lib/news-data";
import { cn } from "@/lib/utils";
import { listVisibleCategories } from "@/server/categories/categories";
import { getConfig } from "@/server/config";
import { getDb } from "@/server/db/client";
import { getPlanView } from "@/server/plans/plans";
import { freeForMembers } from "@/server/reading/reading";
import { getCurrentActor } from "@/server/request";

type SiteHeaderProps = {
  activeHref?: string;
  className?: string;
};

/** Minimal, non-sensitive account info for the header (DTO, no ids or flags beyond what the UI needs). */
export async function getHeaderAccount(): Promise<HeaderAccountInfo> {
  const actor = await getCurrentActor();
  if (actor.kind === "anonymous") return null;
  const { user } = actor;
  const isEditorial = user.role !== "member";
  return {
    label: user.displayName || user.email.split("@")[0],
    email: user.email,
    isAdmin: user.role === "system-admin" || user.role === "admin",
    isEditorial,
    // Same rule as the paywall: editorial roles, a verified member while reading is free for members,
    // or a plan that is active and not past its expiry date (JST).
    hasFullAccess:
      isEditorial ||
      (freeForMembers(getConfig()) && user.emailVerifiedAt != null) ||
      getPlanView({ db: getDb(), now: new Date(), config: getConfig() }, user.id).status === "active",
  };
}

/** The masthead's call to action: free sign-up while reading is free for members, otherwise the subscription. */
export type JoinCta = { href: string; short: string; long: string } | null;

export function getJoinCta(account: HeaderAccountInfo): JoinCta {
  if (freeForMembers(getConfig())) return account ? null : { href: "/register", short: "無料登録", long: "無料会員登録" };
  return account?.hasFullAccess ? null : { href: "/subscribe", short: "購読", long: "電子版を購読" };
}

/** The sidebar promotion (category and article pages), or null when it has nothing to offer this reader. */
export function getPromoCta(account: HeaderAccountInfo, body: string): { title: string; body: string; cta: string; href: string } | null {
  const title = "ベトナム経済の深層を毎日お届け";
  if (freeForMembers(getConfig())) {
    return account ? null : { title, body: "無料会員登録で、すべての記事を全文でお読みいただけます。", cta: "無料会員登録", href: "/register" };
  }
  return account?.hasFullAccess ? null : { title, body, cta: "電子版を購読する", href: "/subscribe" };
}

/**
 * Sticky masthead. Desktop: brand, inline section nav and actions on one row.
 * Mobile: menu sheet + brand + actions, with a horizontally scrolling section bar below.
 */
/** トップ + the visible categories in their configured order (US-60). */
export function getNavItems(): NavItem[] {
  return [{ label: "トップ", href: "/" }, ...listVisibleCategories(getDb()).map((c) => ({ label: c.name, href: `/category/${c.slug}` }))];
}

export async function SiteHeader({ activeHref, className }: SiteHeaderProps) {
  const account = await getHeaderAccount();
  const navItems = getNavItems();
  const join = getJoinCta(account);

  return (
    <header className={cn("sticky top-0 z-30 border-b border-border bg-surface-lowest", className)}>
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-gutter-sm px-page-margin py-gutter-sm lg:gap-gutter-md">
        <div className="flex min-w-0 items-center gap-gutter-sm">
          <div className="lg:hidden">
            <MobileNavSheet activeHref={activeHref} account={account} navItems={navItems} join={join} />
          </div>
          <Link
            href="/"
            className="shrink-0 whitespace-nowrap font-headline max-lg:inline-flex max-lg:min-h-11 max-lg:items-center text-title-lg tracking-tight text-primary"
          >
            {siteName}
          </Link>
        </div>

        <nav aria-label="主要カテゴリ" className="hidden min-w-0 flex-1 justify-center overflow-x-auto lg:flex">
          <NavLinks items={navItems} activeHref={activeHref} />
        </nav>

        <div className="flex shrink-0 items-center gap-gutter-xs">
          <Link href="/search" aria-label="記事を検索" className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "size-9 text-foreground")}>
            <Search className="size-5" aria-hidden="true" />
          </Link>
          {account ? <HeaderAccountMenu account={account} /> : <LoginLink className="hidden lg:inline-flex" />}
          {join ? (
            <Link href={join.href} className={buttonVariants({ size: "sm" })}>
              <span className="lg:hidden">{join.short}</span>
              <span className="hidden lg:inline">{join.long}</span>
            </Link>
          ) : null}
        </div>
      </div>

      <ScrollRow as="nav" aria-label="カテゴリ一覧" className="border-t border-border px-gutter-md lg:hidden">
        <NavLinks items={navItems} activeHref={activeHref} />
      </ScrollRow>
    </header>
  );
}

"use client";

import Link from "next/link";
import { Menu } from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { LoginLink, useLogout, type HeaderAccountInfo } from "@/components/layout/header-account";
import { NavLinks, type NavItem } from "@/components/layout/nav-links";
import { siteName } from "@/lib/news-data";
import { cn } from "@/lib/utils";

/** Mobile menu: category list plus account actions, in a shadcn Sheet. */
export function MobileNavSheet({
  activeHref,
  account,
  navItems,
  join = { href: "/subscribe", long: "電子版を購読" },
}: {
  activeHref?: string;
  account: HeaderAccountInfo;
  navItems: NavItem[];
  /** The sign-up / subscribe button for signed-out readers (see getJoinCta). */
  join?: { href: string; long: string } | null;
}) {
  const { pending, logout } = useLogout();
  return (
    <Sheet>
      <SheetTrigger
        render={
          <Button variant="ghost" size="icon" aria-label="メニューを開く" className="size-9 text-foreground" />
        }
      >
        <Menu className="size-5" aria-hidden="true" />
      </SheetTrigger>

      <SheetContent side="left" className="w-[85vw] max-w-sm gap-0 bg-surface-lowest p-0">
        <SheetHeader className="border-b border-border p-gutter-md">
          <SheetTitle className="font-headline text-title-lg tracking-tight text-primary">{siteName}</SheetTitle>
          <SheetDescription className="font-label text-label-md text-on-surface-variant">カテゴリ</SheetDescription>
        </SheetHeader>

        <NavLinks items={navItems} orientation="vertical" activeHref={activeHref} className="py-gutter-sm" />

        <div className="mt-auto flex flex-wrap gap-gutter-sm border-t border-border p-gutter-md">
          {account ? (
            <>
              <p className="w-full truncate font-label text-label-md text-on-surface-variant">{account.email}</p>
              <Link href="/account" className={cn(buttonVariants({ variant: "outline" }), "flex-1")}>
                マイページ
              </Link>
              {account.isEditorial ? (
                <Link href="/editor" className={cn(buttonVariants({ variant: "outline" }), "flex-1")}>
                  記事管理
                </Link>
              ) : null}
              {account.isAdmin ? (
                <Link href="/admin/users" className={cn(buttonVariants({ variant: "outline" }), "flex-1")}>
                  管理画面
                </Link>
              ) : null}
              <Button variant="ghost" className="w-full" onClick={logout} disabled={pending}>
                ログアウト
              </Button>
            </>
          ) : (
            <>
              <LoginLink className="h-8 flex-1" />
              {join ? (
                <Link href={join.href} className={cn(buttonVariants(), "flex-1")}>
                  {join.long}
                </Link>
              ) : null}
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

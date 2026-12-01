"use client";

import { useTransition } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FilePenLine, LogOut, Settings, ShieldCheck, UserRound } from "lucide-react";

import { logoutAction } from "@/app/actions/auth";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

/** What the header needs to know about the signed-in user — nothing sensitive. */
export type HeaderAccountInfo = {
  label: string;
  email: string;
  isAdmin: boolean;
  isEditorial: boolean;
  /** Reads every article: an editorial role or a plan in effect today. Hides the 購読 calls to action. */
  hasFullAccess: boolean;
} | null;

/** Login link that brings the reader back to the current page afterwards (AC-01.01). */
export function LoginLink({ className }: { className?: string }) {
  const pathname = usePathname();
  const next = pathname && pathname !== "/login" ? `?next=${encodeURIComponent(pathname)}` : "";
  return (
    <Link href={`/login${next}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }), className)}>
      ログイン
    </Link>
  );
}

export function useLogout() {
  const [pending, startTransition] = useTransition();
  return { pending, logout: () => startTransition(() => logoutAction()) };
}

/** Header account menu: signed-in state with My page, admin and logout. */
export function HeaderAccountMenu({ account }: { account: NonNullable<HeaderAccountInfo> }) {
  const { pending, logout } = useLogout();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="ghost" size="sm" className="max-w-40 gap-gutter-xs text-foreground" aria-label={`アカウントメニュー（${account.email}）`} />
        }
      >
        <UserRound className="size-5 shrink-0" aria-hidden="true" />
        <span className="hidden truncate font-label text-label-md lg:inline">{account.label}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="truncate">{account.email}</DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link href="/account" />}>
          <Settings aria-hidden="true" />
          マイページ
        </DropdownMenuItem>
        {account.isEditorial ? (
          <DropdownMenuItem render={<Link href="/editor" />}>
            <FilePenLine aria-hidden="true" />
            記事管理
          </DropdownMenuItem>
        ) : null}
        {account.isAdmin ? (
          <DropdownMenuItem render={<Link href="/admin/users" />}>
            <ShieldCheck aria-hidden="true" />
            管理画面
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={logout} disabled={pending}>
          <LogOut aria-hidden="true" />
          ログアウト
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

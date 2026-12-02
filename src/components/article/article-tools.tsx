"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bookmark, Share2 } from "lucide-react";

import { setSavedAction } from "@/app/actions/reading";
import type { HeaderAccountInfo } from "@/components/layout/header-account";
import { MobileNavSheet } from "@/components/layout/mobile-nav-sheet";
import type { NavItem } from "@/components/layout/nav-links";
import { Button } from "@/components/ui/button";
import { siteName } from "@/lib/news-data";
import { cn } from "@/lib/utils";

type SaveProps = {
  articleId: string;
  initialSaved: boolean;
  signedIn: boolean;
  /** Where anonymous readers are sent (AC-43.01). */
  loginHref: string;
};

/** Save toggle (US-43): anonymous readers go to /login; members toggle their bookmark. */
function useSave({ articleId, initialSaved, signedIn, loginHref }: SaveProps) {
  const router = useRouter();
  const [saved, setSaved] = useState(initialSaved);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const toggle = () => {
    if (!signedIn) {
      router.push(loginHref);
      return;
    }
    const next = !saved;
    setSaved(next);
    setError(null);
    startTransition(async () => {
      const result = await setSavedAction(articleId, next);
      if (!result.ok) {
        setSaved(!next);
        if (result.needsLogin) router.push(loginHref);
        else setError(result.message ?? "保存できませんでした。");
      }
    });
  };
  return { saved, pending, error, toggle };
}

export function SaveButton(props: SaveProps & { className?: string }) {
  const { saved, pending, error, toggle } = useSave(props);
  return (
    <span className="inline-flex flex-col">
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-pressed={saved}
        disabled={pending}
        onClick={toggle}
        className={cn("h-8 gap-gutter-xs bg-surface-lowest px-gutter-sm font-label text-label-md text-foreground", saved && "border-primary text-primary", props.className)}
      >
        <Bookmark className={cn("size-4", saved && "fill-current")} aria-hidden="true" />
        {saved ? "保存済み" : "記事を保存"}
      </Button>
      {error ? (
        <span role="alert" className="font-label text-label-md text-destructive">
          {error}
        </span>
      ) : null}
    </span>
  );
}

/** Copies the canonical article URL `/articles/{slug}` (AC-43.04), never the current query string. */
function useShare(path: string) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    try {
      await navigator.clipboard.writeText(new URL(path, window.location.origin).toString());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable (insecure context or permission): nothing to do.
    }
  };
  return { copied, share };
}

export function ShareButton({ path, className }: { path: string; className?: string }) {
  const { copied, share } = useShare(path);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={share}
      aria-label="記事のリンクをコピー"
      className={cn("h-8 gap-gutter-xs bg-surface-lowest px-gutter-sm font-label text-label-md text-foreground", className)}
    >
      <Share2 className="size-4" aria-hidden="true" />
      <span aria-live="polite">{copied ? "コピーしました" : "共有"}</span>
    </Button>
  );
}

/**
 * Mobile article header: the menu (every section, account actions), the
 * masthead linking home, and icon-only save and share. A reader who lands
 * here from search or social can always get to the rest of the site.
 */
export function ArticleTopBar({
  activeHref,
  account,
  navItems,
  path,
  save,
  join,
  className,
}: {
  activeHref?: string;
  account: HeaderAccountInfo;
  navItems: NavItem[];
  /** Sign-up / subscribe button in the menu for signed-out readers. */
  join?: { href: string; long: string } | null;
  path: string;
  save: SaveProps;
  className?: string;
}) {
  const { saved, pending, toggle } = useSave(save);
  const { copied, share } = useShare(path);
  return (
    <header className={cn("sticky top-0 z-30 flex items-center justify-between gap-gutter-xs border-b border-border bg-surface-lowest px-gutter-sm py-gutter-xs", className)}>
      <div className="flex min-w-0 items-center gap-gutter-xs">
        <MobileNavSheet activeHref={activeHref} account={account} navItems={navItems} join={join} />
        <Link
          href="/"
          className="inline-flex min-h-11 min-w-0 items-center truncate whitespace-nowrap font-headline text-title-md tracking-tight text-primary min-[380px]:text-title-lg"
        >
          {siteName}
        </Link>
      </div>
      <div className="flex shrink-0 items-center">
        <Button type="button" variant="ghost" size="icon" aria-label={saved ? "保存済み" : "記事を保存"} aria-pressed={saved} disabled={pending} onClick={toggle} className={cn("size-9 text-foreground", saved && "text-primary")}>
          <Bookmark className={cn("size-5", saved && "fill-current")} aria-hidden="true" />
        </Button>
        <Button type="button" variant="ghost" size="icon" aria-label={copied ? "コピーしました" : "記事のリンクをコピー"} onClick={share} className="size-9 text-foreground">
          <Share2 className="size-5" aria-hidden="true" />
        </Button>
      </div>
    </header>
  );
}

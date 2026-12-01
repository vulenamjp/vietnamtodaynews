import Link from "next/link";

import { SiteFrame } from "@/components/layout/site-frame";
import { cn } from "@/lib/utils";

/** Chrome for the editorial pages (reporters, reviewers, admins). */
export function EditorShell({
  active,
  title,
  showAll,
  canCreate,
  actions,
  children,
}: {
  active: "mine" | "all" | "new" | "review" | "comments" | null;
  title: string;
  /** Reviewer, admin, system admin: the review queue and the all-articles list. */
  showAll: boolean;
  canCreate: boolean;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const tabs = [
    { key: "review", href: "/review", label: "審査キュー", visible: showAll },
    { key: "comments", href: "/review/comments", label: "コメント管理", visible: showAll },
    { key: "mine", href: "/editor", label: "自分の記事", visible: true },
    { key: "all", href: "/editor?scope=all", label: "すべての記事", visible: showAll },
    { key: "new", href: "/editor/articles/new", label: "新規作成", visible: canCreate },
  ] as const;
  return (
    <SiteFrame ticker={null}>
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-gutter-lg px-page-margin py-gutter-lg">
        <nav aria-label="記事管理" className="flex gap-gutter-md overflow-x-auto border-b border-border [scrollbar-width:none]">
          {tabs
            .filter((tab) => tab.visible)
            .map((tab) => (
              <Link
                key={tab.key}
                href={tab.href}
                aria-current={active === tab.key ? "page" : undefined}
                className={cn(
                  "-mb-px shrink-0 border-b-2 pb-gutter-xs font-label text-label-lg",
                  active === tab.key ? "border-primary text-primary" : "border-transparent text-on-surface-variant hover:text-foreground"
                )}
              >
                {tab.label}
              </Link>
            ))}
        </nav>
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <h1 className="font-headline text-headline-md text-foreground">{title}</h1>
          {actions}
        </div>
        {children}
      </main>
    </SiteFrame>
  );
}

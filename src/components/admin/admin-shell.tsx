import Link from "next/link";
import { ShieldAlert } from "lucide-react";

import { SiteFrame } from "@/components/layout/site-frame";
import { cn } from "@/lib/utils";

const sections = [
  { href: "/admin/users", label: "ユーザー" },
  { href: "/admin/plans", label: "プラン" },
  { href: "/admin/categories", label: "カテゴリ" },
  { href: "/admin/trash", label: "ゴミ箱" },
  { href: "/admin/audit", label: "監査ログ" },
] as const;

/** Chrome for admin pages. Navigation only — every page authorizes through its service call. */
export function AdminShell({
  active,
  title,
  actions,
  children,
}: {
  active: (typeof sections)[number]["href"];
  title: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <SiteFrame ticker={null}>
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-gutter-lg px-page-margin py-gutter-lg">
        <nav aria-label="管理メニュー" className="flex gap-gutter-md overflow-x-auto border-b border-border [scrollbar-width:none]">
          {sections.map((section) => (
            <Link
              key={section.href}
              href={section.href}
              aria-current={active === section.href ? "page" : undefined}
              className={cn(
                "-mb-px shrink-0 border-b-2 pb-gutter-xs font-label text-label-lg",
                active === section.href ? "border-primary text-primary" : "border-transparent text-on-surface-variant hover:text-foreground"
              )}
            >
              {section.label}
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

/** Shown when the service refused the viewer (the refusal is already in the audit log). */
export function AccessDenied() {
  return (
    <div role="alert" className="flex items-start gap-gutter-sm rounded-sm border border-destructive/40 bg-destructive/5 p-gutter-md">
      <ShieldAlert className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden="true" />
      <div className="flex flex-col gap-gutter-xs">
        <p className="font-title text-title-md text-foreground">このページを表示する権限がありません。</p>
        <p className="font-body text-body-md text-on-surface-variant">管理者またはシステム管理者のアカウントでログインしてください。</p>
      </div>
    </div>
  );
}

/** Builds a URL for the same page with some query parameters replaced. */
export function withParams(path: string, current: Record<string, string | undefined>, changes: Record<string, string | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...current, ...changes })) if (value) params.set(key, value);
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

export function Pager({
  path,
  params,
  page,
  pageSize,
  total,
}: {
  path: string;
  params: Record<string, string | undefined>;
  page: number;
  pageSize: number;
  total: number;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const linkClass = "rounded-sm border border-border bg-surface-lowest px-gutter-sm py-gutter-xs font-label text-label-md text-primary hover:bg-surface-low";
  return (
    <nav aria-label="ページ送り" className="flex flex-wrap items-center justify-between gap-gutter-sm">
      <p className="font-label text-label-md text-on-surface-variant">
        全{total}件中 {total === 0 ? 0 : (page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)}件
      </p>
      <div className="flex items-center gap-gutter-xs">
        {page > 1 ? (
          <Link href={withParams(path, params, { page: String(page - 1) })} className={linkClass}>
            前へ
          </Link>
        ) : null}
        <span className="font-label text-label-md text-on-surface-variant">
          {page} / {pages}
        </span>
        {page < pages ? (
          <Link href={withParams(path, params, { page: String(page + 1) })} className={linkClass}>
            次へ
          </Link>
        ) : null}
      </div>
    </nav>
  );
}

/** Loads page data through a service; a 403 becomes the access-denied view instead of an error page. */
export function loadOrDeny<T>(load: () => T): { data: T; denied: false } | { data: null; denied: true } {
  try {
    return { data: load(), denied: false };
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && (error.code === "forbidden" || error.code === "unauthenticated")) {
      return { data: null, denied: true };
    }
    throw error;
  }
}

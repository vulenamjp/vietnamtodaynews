import Link from "next/link";

import { SiteFrame } from "@/components/layout/site-frame";
import { cn } from "@/lib/utils";

const tabs = [
  { href: "/account", label: "マイページ" },
  { href: "/account/saved", label: "保存した記事" },
  { href: "/account/password", label: "パスワード変更" },
] as const;

/** Page chrome for signed-in member pages. */
export function AccountShell({ active, title, children }: { active: string; title: string; children: React.ReactNode }) {
  return (
    <SiteFrame ticker={null}>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-gutter-lg px-page-margin py-gutter-lg lg:py-section">
        <nav aria-label="アカウント" className="flex gap-gutter-md overflow-x-auto border-b border-border [scrollbar-width:none]">
          {tabs.map((tab) => (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active === tab.href ? "page" : undefined}
              className={cn(
                "-mb-px border-b-2 pb-gutter-xs font-label text-label-lg",
                active === tab.href ? "border-primary text-primary" : "border-transparent text-on-surface-variant hover:text-foreground"
              )}
            >
              {tab.label}
            </Link>
          ))}
        </nav>
        <h1 className="font-headline text-headline-md text-foreground lg:text-headline-lg">{title}</h1>
        {children}
      </main>
    </SiteFrame>
  );
}

export function Section({ title, children, id }: { title: string; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} aria-labelledby={id ? `${id}-title` : undefined} className="flex flex-col gap-gutter-md rounded-sm border border-border bg-card p-gutter-lg">
      <h2 id={id ? `${id}-title` : undefined} className="font-title text-title-lg text-foreground">
        {title}
      </h2>
      {children}
    </section>
  );
}

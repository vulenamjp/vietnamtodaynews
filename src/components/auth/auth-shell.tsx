import Link from "next/link";

import { MinimalHeader } from "@/components/layout/minimal-header";
import { SiteFrame } from "@/components/layout/site-frame";
import { Panel } from "@/components/news/panel";

/** Centered single-card layout shared by login, registration and password pages. */
export function AuthShell({
  title,
  description,
  children,
  footer,
  hideTermsReminder,
}: {
  title: string;
  description?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** The re-consent page itself does not need the banner pointing to it. */
  hideTermsReminder?: boolean;
}) {
  return (
    <SiteFrame
      ticker={null}
      footer="minimal"
      termsReminder={!hideTermsReminder}
      header={
        <MinimalHeader
          right={
            <Link
              href="/"
              className="hidden items-center gap-gutter-xs font-label text-label-md text-on-surface-variant hover:text-primary lg:inline-flex"
            >
              トップページへ戻る
            </Link>
          }
        />
      }
    >
      <main className="flex flex-1 items-center justify-center px-page-margin py-gutter-lg lg:py-section">
        <Panel className="w-full max-w-md gap-gutter-lg p-gutter-lg lg:p-gutter-xl">
          <header className="flex flex-col gap-gutter-xs text-center">
            <h1 className="font-headline text-display-lg-mobile text-foreground lg:text-headline-lg">{title}</h1>
            {description ? <p className="font-body text-body-md text-on-surface-variant">{description}</p> : null}
          </header>
          {children}
          {footer ? <div className="flex flex-col gap-gutter-xs border-t border-border pt-gutter-md text-center">{footer}</div> : null}
        </Panel>
      </main>
    </SiteFrame>
  );
}

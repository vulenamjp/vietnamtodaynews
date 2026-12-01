import Link from "next/link";

import { copyright, footerLinks, footerTagline, siteName } from "@/lib/news-data";
import { cn } from "@/lib/utils";

// The 特商法 page must be reachable from every page that leads to a purchase.
const fullLinks = [footerLinks.about, footerLinks.terms, footerLinks.privacy, footerLinks.tokusho];
const minimalLinks = [footerLinks.terms, footerLinks.privacy, footerLinks.tokusho];

function FooterLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="inline-flex min-h-11 items-center font-label text-label-md lg:min-h-0 text-on-surface-variant hover:text-primary">
      {label}
    </Link>
  );
}

/**
 * Site footer. `full` for the magazine pages, `minimal` for login and
 * subscription flows.
 */
export function SiteFooter({ variant = "full" }: { variant?: "full" | "minimal" }) {
  if (variant === "minimal") {
    return (
      <footer className="border-t border-border bg-surface-lowest">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-gutter-md px-page-margin py-gutter-md">
          <span className="font-label text-label-md text-on-surface-variant">{copyright}</span>
          <div className="flex items-center gap-gutter-md">
            {minimalLinks.map((link) => (
              <FooterLink key={link.label} href={link.href} label={link.label} />
            ))}
          </div>
        </div>
      </footer>
    );
  }

  return (
    <footer className="mt-auto border-t border-border bg-surface-lowest">
      <div
        className={cn(
          "mx-auto flex max-w-7xl flex-col items-start justify-between gap-gutter-lg px-page-margin py-gutter-xl md:flex-row md:items-center"
        )}
      >
        <div className="flex flex-col gap-gutter-xs">
          <span className="font-headline text-headline-md text-primary">{siteName}</span>
          <span className="font-body text-body-md text-on-surface-variant">{footerTagline}</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-gutter-lg lg:gap-y-gutter-lg">
          {fullLinks.map((link) => (
            <FooterLink key={link.label} href={link.href} label={link.label} />
          ))}
          <span className="font-label text-label-md text-on-surface-variant">{copyright}</span>
        </div>
      </div>
    </footer>
  );
}

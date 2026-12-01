import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { siteName } from "@/lib/news-data";

/**
 * Slim header for login and subscription flows: brand on the left
 * (with a back arrow on mobile) and an optional action on the right.
 */
export function MinimalHeader({ right }: { right?: React.ReactNode }) {
  return (
    <header className="border-b border-border bg-surface-lowest">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-gutter-md px-page-margin py-gutter-sm">
        <Link href="/" className="inline-flex min-h-11 items-center gap-gutter-xs text-foreground lg:min-h-0">
          <ArrowLeft className="size-5 lg:hidden" aria-hidden="true" />
          <span className="font-headline text-title-lg tracking-tight text-primary">{siteName}</span>
        </Link>
        {right}
      </div>
    </header>
  );
}

import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Figure } from "@/components/news/typography";
import { cn } from "@/lib/utils";

type BreakingBannerProps = {
  label: string;
  title: string;
  href: string;
  time?: string;
  className?: string;
};

/** Breaking-news strip. Crimson is reserved for this flag and negative deltas. */
export function BreakingBanner({ label, title, href, time, className }: BreakingBannerProps) {
  return (
    <section
      aria-label="速報ニュース"
      className={cn(
        "flex items-start gap-gutter-sm rounded-sm border border-border bg-surface-lowest px-gutter-md py-gutter-sm lg:items-center lg:gap-gutter-md lg:py-gutter-xs",
        className
      )}
    >
      <Badge
        role="status"
        className="h-auto shrink-0 rounded-sm bg-breaking px-gutter-sm py-gutter-xs font-label text-label-md text-white hover:bg-breaking"
      >
        {label}
      </Badge>
      <Link
        href={href}
        className="min-w-0 font-title text-title-md text-foreground transition-colors duration-state-change ease-state-change hover:text-primary lg:truncate"
      >
        {title}
      </Link>
      {time ? (
        <Figure tone="muted" className="ml-auto hidden shrink-0 lg:inline">
          {time}
        </Figure>
      ) : null}
    </section>
  );
}

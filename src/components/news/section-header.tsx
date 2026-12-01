import Link from "next/link";

import { SectionTitle } from "@/components/news/typography";
import { cn } from "@/lib/utils";

type SectionHeaderProps = {
  title: string;
  /** Optional "see all" link */
  href?: string;
  linkLabel?: string;
  /** `rule`: serif title over a bottom hairline (feature sections). `plain`: sans title inside panels. */
  variant?: "rule" | "plain";
  as?: "h1" | "h2" | "h3";
  className?: string;
};

/** Section title row with an optional trailing link, used at the top of each content block. */
export function SectionHeader({
  title,
  href,
  linkLabel = "一覧を見る",
  variant = "rule",
  as = "h2",
  className,
}: SectionHeaderProps) {
  const isRule = variant === "rule";

  return (
    <div
      className={cn(
        "flex items-center justify-between gap-gutter-sm",
        isRule ? "border-b border-border pb-gutter-xs" : "border-b border-border pb-gutter-sm",
        className
      )}
    >
      {isRule ? (
        <SectionTitle as={as}>{title}</SectionTitle>
      ) : (
        <h2 className={cn("font-title text-title-lg text-foreground", as === "h3" && "text-title-md")}>{title}</h2>
      )}
      {href ? (
        <Link
          href={href}
          className="shrink-0 font-label text-label-md text-primary hover:underline max-lg:-my-3 max-lg:inline-flex max-lg:min-h-11 max-lg:items-center lg:text-label-lg"
        >
          {linkLabel}
        </Link>
      ) : null}
    </div>
  );
}

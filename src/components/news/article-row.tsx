import Link from "next/link";

import { Eyebrow, Figure } from "@/components/news/typography";
import { FreeForNowBadge, MembersBadge } from "@/components/news/members-badge";
import { NewsImage } from "@/components/news/news-image";
import type { ImageKey } from "@/lib/news-data";
import { cn } from "@/lib/utils";

type ThumbSize = "sm" | "md" | "lg";

const thumbClass: Record<ThumbSize, string> = {
  sm: "h-14 w-20",
  md: "h-14 w-20 lg:h-16 lg:w-24",
  lg: "h-14 w-20 lg:h-20 lg:w-32",
};

const titleClass: Record<ThumbSize, string> = {
  sm: "font-title text-title-md",
  md: "font-title text-title-md",
  lg: "font-title text-title-md lg:text-title-lg",
};

export type ArticleRowProps = {
  href: string;
  category: string;
  /** Timestamp or date label, rendered in mono figures */
  time?: string;
  title: string;
  dek?: string;
  image?: ImageKey | string;
  imageAlt?: string;
  /** 会員限定 / 「期間限定で無料公開中」 (AC-42.04/05). Omit for no badge. */
  badge?: "members" | "unlocked";
  /** Controls thumbnail and title size; `sm` is the compact rail variant */
  size?: ThumbSize;
  className?: string;
};

/**
 * Reusable article list row: kicker + timestamp, headline, optional dek,
 * and a thumbnail on the right. Used in feeds, category lists and rails.
 */
export function ArticleRow({
  href,
  category,
  time,
  title,
  dek,
  image,
  imageAlt,
  badge,
  size = "md",
  className,
}: ArticleRowProps) {
  return (
    <Link href={href} className={cn("group flex items-start gap-gutter-md", className)}>
      <div className="flex min-w-0 flex-1 flex-col gap-gutter-xs">
        <div className="flex flex-wrap items-center gap-x-gutter-sm gap-y-0.5">
          <Eyebrow className="whitespace-nowrap">{category}</Eyebrow>
          {time ? <Figure tone="muted">{time}</Figure> : null}
          {badge === "unlocked" ? <FreeForNowBadge className="py-0" /> : badge === "members" ? <MembersBadge className="py-0" /> : null}
        </div>
        <p
          className={cn(
            titleClass[size],
            "text-foreground transition-colors duration-state-change ease-state-change group-hover:text-primary"
          )}
        >
          {title}
        </p>
        {dek ? <p className="hidden font-body text-body-md text-on-surface-variant lg:block">{dek}</p> : null}
      </div>
      {image && imageAlt !== undefined ? (
        <NewsImage image={image} alt={imageAlt} sizes="128px" className={cn("shrink-0", thumbClass[size])} />
      ) : null}
    </Link>
  );
}

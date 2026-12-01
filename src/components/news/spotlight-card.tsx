import Link from "next/link";

import { Panel } from "@/components/news/panel";
import { FreeForNowBadge, MembersBadge } from "@/components/news/members-badge";
import { NewsImage } from "@/components/news/news-image";
import { Eyebrow, Figure } from "@/components/news/typography";
import type { SpotlightCard as SpotlightCardData } from "@/lib/news-data";
import { cn } from "@/lib/utils";

/** Category spotlight tile: image, kicker and date, headline and standfirst. */
export function SpotlightCard({ card, className }: { card: SpotlightCardData; className?: string }) {
  return (
    <Link href={card.href} className={cn("group block h-full", className)}>
      <Panel className="flex h-full flex-col gap-gutter-sm transition-colors duration-state-change ease-state-change group-hover:bg-surface-low">
        <NewsImage
          image={card.image}
          alt={card.imageAlt}
          sizes="(min-width: 768px) 33vw, 100vw"
          className="aspect-video w-full"
        />
        <header className="flex items-center justify-between gap-gutter-sm">
          <span className="flex items-center gap-gutter-xs">
            <Eyebrow>{card.category}</Eyebrow>
            {card.badge === "unlocked" ? <FreeForNowBadge className="py-0" /> : card.badge === "members" ? <MembersBadge className="py-0" /> : null}
          </span>
          <Figure tone="muted">{card.date}</Figure>
        </header>
        <div className="flex flex-1 flex-col">
          <p className="font-title text-title-md text-foreground transition-colors duration-state-change ease-state-change group-hover:text-primary">
            {card.title}
          </p>
          <p className="mt-gutter-xs font-body text-body-md text-on-surface-variant">{card.excerpt}</p>
        </div>
      </Panel>
    </Link>
  );
}

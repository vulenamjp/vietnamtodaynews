import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { Panel } from "@/components/news/panel";
import { FreeForNowBadge, MembersBadge } from "@/components/news/members-badge";
import { NewsImage } from "@/components/news/news-image";
import { DisplayHeading, Eyebrow, Figure, SectionTitle } from "@/components/news/typography";
import type { ImageKey } from "@/lib/news-data";
import { cn } from "@/lib/utils";

type LeadStoryProps = {
  href: string;
  category: string;
  time: string;
  title: string;
  dek?: string;
  image: ImageKey | string;
  imageAlt: string;
  membersOnly?: boolean;
  /** In an unlock window: show 「期間限定で無料公開中」 instead of 会員限定 (AC-37.10). */
  unlocked?: boolean;
  /** `stacked`: image over headline (home). `split`: image left, text right on desktop (category). */
  layout?: "stacked" | "split";
  /** Short bullet links shown under the story (home lead) */
  related?: { href: string; text: string }[];
  /** Heading level of the title in the split layout (h2 by default). */
  headingLevel?: "h2" | "h3";
  className?: string;
};

/** Lead story card: the single most prominent article on a page. */
export function LeadStory({
  href,
  category,
  time,
  title,
  dek,
  image,
  imageAlt,
  membersOnly,
  unlocked,
  layout = "stacked",
  related,
  headingLevel = "h2",
  className,
}: LeadStoryProps) {
  const header = (
    <div className="flex items-center justify-between gap-gutter-sm">
      <div className="flex items-center gap-gutter-sm">
        <Eyebrow>{category}</Eyebrow>
        {unlocked ? <FreeForNowBadge /> : membersOnly ? <MembersBadge /> : null}
      </div>
      <Figure tone="muted">{time}</Figure>
    </div>
  );

  if (layout === "split") {
    return (
      <Panel className={cn("grid grid-cols-1 items-center gap-gutter-md md:grid-cols-12", className)}>
        <Link href={href} className="group md:col-span-5">
          <NewsImage image={image} alt={imageAlt} sizes="(min-width: 768px) 40vw, 100vw" className="aspect-video w-full" />
        </Link>
        <div className="flex flex-col gap-gutter-xs md:col-span-7">
          {header}
          <Link href={href} className="group">
            <SectionTitle as={headingLevel} className={cn("text-headline-md transition-colors duration-state-change ease-state-change group-hover:text-primary text-balance", headingLevel === "h2" && "lg:text-headline-lg")}>
              {title}
            </SectionTitle>
            {dek ? <p className="mt-gutter-xs font-body text-body-md text-pretty text-on-surface-variant">{dek}</p> : null}
          </Link>
        </div>
      </Panel>
    );
  }

  return (
    <Panel className={cn("flex flex-col gap-gutter-md", className)}>
      {header}
      <Link href={href} className="group flex flex-col gap-gutter-md">
        <NewsImage image={image} alt={imageAlt} priority sizes="(min-width: 1024px) 40vw, 100vw" className="aspect-video w-full" />
        <DisplayHeading
          as="h1"
          className={cn("transition-colors duration-state-change ease-state-change group-hover:text-primary")}
        >
          {title}
        </DisplayHeading>
        {dek ? <p className="font-body text-body-md text-pretty text-on-surface-variant">{dek}</p> : null}
      </Link>

      {related && related.length > 0 ? (
        <ul aria-label="関連ニュース" className="mt-auto flex flex-col gap-gutter-sm border-t max-lg:gap-0 border-border pt-gutter-md">
          {related.map((item) => (
            <li key={item.href}>
              <Link href={item.href} className="group flex items-start gap-gutter-sm max-lg:min-h-11 max-lg:items-center">
                <ArrowRight className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                <span className="font-body text-body-md text-foreground group-hover:text-primary">{item.text}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </Panel>
  );
}

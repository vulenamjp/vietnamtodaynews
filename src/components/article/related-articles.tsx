import { ArticleRow } from "@/components/news/article-row";
import { Panel } from "@/components/news/panel";
import { articleHref } from "@/lib/routes";
import type { ArticleSummary } from "@/lib/news-data";
import { cn } from "@/lib/utils";

/** Compact list of related stories, used in the desktop rail and below the article on mobile. */
export function RelatedArticles({
  title,
  items,
  className,
}: {
  title: string;
  items: ArticleSummary[];
  className?: string;
}) {
  return (
    <Panel className={cn("gap-gutter-sm", className)}>
      <h2 className="border-b border-border pb-gutter-sm font-title text-title-lg text-foreground">{title}</h2>
      <ul className="flex flex-col divide-y divide-border">
        {items.map((item) => (
          <li key={item.slug} className="py-gutter-sm">
            <ArticleRow
              href={articleHref(item.slug)}
              category={item.category}
              title={item.title}
              image={item.image}
              imageAlt={item.imageAlt}
              size="sm"
            />
          </li>
        ))}
      </ul>
    </Panel>
  );
}

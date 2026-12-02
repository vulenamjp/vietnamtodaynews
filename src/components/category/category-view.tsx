import Link from "next/link";

import { AccessRanking } from "@/components/news/access-ranking";
import { ArticleRow } from "@/components/news/article-row";
import { LeadStory } from "@/components/news/lead-story";
import { ExchangeRatePanel } from "@/components/news/market-snapshot";
import { Panel } from "@/components/news/panel";
import { SubscribeCta } from "@/components/news/subscribe-cta";
import { Eyebrow, Figure } from "@/components/news/typography";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { buttonVariants } from "@/components/ui/button";
import { formatJst } from "@/lib/jst";
import { articleHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

export type CategoryCard = {
  id: string;
  slug: string;
  title: string;
  sapo: string | null;
  topic: string | null;
  image: string | null;
  imageAlt: string;
  publishedAt: Date;
  badge: "members" | "unlocked";
};

export type CategoryViewProps = {
  slug: string;
  title: string;
  totalCount: number;
  topics: string[];
  activeTopic: string | null;
  /** Shown big on the first page only. */
  featured: CategoryCard | null;
  articles: CategoryCard[];
  page: number;
  pageSize: number;
  /** Total of the current filter (for pagination). */
  filteredTotal: number;
  /** This category's own ranking (AC-45.07). */
  ranking: Record<"24h" | "week", { label: string; items: { href: string; title: string }[] }>;
  /** False for readers who already read everything (plan in effect, editorial roles). */
  /** Sidebar call to action (see getPromoCta); null hides it. */
  promo?: { title: string; body: string; cta: string; href: string } | null;
};

const dateLabel = (date: Date) => formatJst(date).replace(/^\d+年/, "");

/**
 * Category landing page (US-42): sub-topic chips and pagination are plain
 * links, so the server renders exactly one filtered page per URL.
 */
export function CategoryView({ slug, title, totalCount, topics, activeTopic, featured, articles, page, pageSize, filteredTotal, ranking, promo = null }: CategoryViewProps) {
  const pages = Math.max(1, Math.ceil(filteredTotal / pageSize));
  const href = (params: { topic?: string | null; page?: number }) => {
    const search = new URLSearchParams();
    const topic = params.topic === undefined ? activeTopic : params.topic;
    if (topic) search.set("topic", topic);
    if (params.page && params.page > 1) search.set("page", String(params.page));
    const query = search.toString();
    return `/category/${slug}${query ? `?${query}` : ""}`;
  };
  const first = filteredTotal === 0 ? 0 : (page - 1) * pageSize + 1;

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-gutter-md px-page-margin py-gutter-md">
      <Panel className="flex flex-col gap-gutter-sm">
        <Breadcrumb className="hidden lg:block">
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink render={<Link href="/" />}>トップ</BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbPage>{title}</BreadcrumbPage>
          </BreadcrumbList>
        </Breadcrumb>

        <div className="flex flex-wrap items-end justify-between gap-gutter-md">
          <h1 className="font-display text-display-lg-mobile text-foreground lg:text-display-lg">{title}</h1>
          <Figure tone="muted">
            <span className="hidden lg:inline">全 {totalCount} 本の記事</span>
            <span className="lg:hidden">{totalCount}件</span>
          </Figure>
        </div>

        {topics.length > 0 ? (
          <nav aria-label="サブトピック絞り込み" className="-mx-gutter-md flex gap-gutter-xs overflow-x-auto border-t border-border px-gutter-md pt-gutter-sm lg:mx-0 lg:flex-wrap lg:px-0">
            {[null, ...topics].map((topic) => {
              const active = activeTopic === topic;
              return (
                <Link
                  key={topic ?? "all"}
                  href={href({ topic, page: 1 })}
                  aria-current={active ? "page" : undefined}
                  className={cn(buttonVariants({ size: "sm", variant: active ? "default" : "outline" }), "h-8 shrink-0 px-gutter-sm font-label text-label-md", !active && "bg-surface-lowest")}
                >
                  {topic ?? "すべて"}
                </Link>
              );
            })}
          </nav>
        ) : null}
      </Panel>

      <div className="grid grid-cols-1 items-start gap-gutter-md lg:grid-cols-12">
        <div className="flex flex-col gap-gutter-md lg:col-span-8">
          {featured ? (
            <LeadStory
              href={articleHref(featured.slug)}
              category={featured.topic ?? title}
              time={dateLabel(featured.publishedAt)}
              title={featured.title}
              dek={featured.sapo ?? undefined}
              image={featured.image ?? "hcmcSkyline"}
              imageAlt={featured.imageAlt}
              membersOnly
              unlocked={featured.badge === "unlocked"}
              layout="split"
            />
          ) : null}

          <Panel className="flex flex-col">
            {articles.length > 0 ? (
              <ul className="flex flex-col divide-y divide-border">
                {articles.map((article) => (
                  <li key={article.id} className="py-gutter-md first:pt-gutter-xs last:pb-gutter-xs">
                    <ArticleRow
                      href={articleHref(article.slug)}
                      category={article.topic ?? title}
                      time={dateLabel(article.publishedAt)}
                      title={article.title}
                      dek={article.sapo ?? undefined}
                      image={article.image ?? undefined}
                      imageAlt={article.imageAlt}
                      badge={article.badge}
                      size="lg"
                    />
                  </li>
                ))}
              </ul>
            ) : featured ? null : (
              <p className="py-gutter-lg text-center font-body text-body-md text-on-surface-variant">該当する記事はありません。</p>
            )}

            {pages > 1 ? (
              <nav aria-label="ページ送り" className="mt-gutter-sm flex flex-wrap items-center justify-between gap-gutter-md border-t border-border pt-gutter-md">
                <Eyebrow tone="muted" className="tabular-nums">
                  {first}〜{Math.min(page * pageSize, filteredTotal)}件 / 全{filteredTotal}件
                </Eyebrow>
                <div className="flex items-center gap-gutter-xs">
                  {page > 1 ? (
                    <Link href={href({ page: page - 1 })} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "bg-surface-lowest")}>
                      前へ
                    </Link>
                  ) : null}
                  <span className="font-label text-label-md text-on-surface-variant">
                    {page} / {pages}
                  </span>
                  {page < pages ? (
                    <Link href={href({ page: page + 1 })} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "bg-surface-lowest")}>
                      次へ
                    </Link>
                  ) : null}
                </div>
              </nav>
            ) : null}
          </Panel>
        </div>

        <aside className="hidden flex-col gap-gutter-md lg:col-span-4 lg:flex">
          <AccessRanking title={`${title}のアクセスランキング`} periods={ranking} />
          <ExchangeRatePanel />
          {promo ? <SubscribeCta {...promo} /> : null}
        </aside>
      </div>
    </main>
  );
}

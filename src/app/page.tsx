import type { Metadata } from "next";

import { SiteFrame } from "@/components/layout/site-frame";
import { AccessRanking } from "@/components/news/access-ranking";
import { ArticleRow } from "@/components/news/article-row";
import { BreakingBanner } from "@/components/news/breaking-banner";
import { LeadStory } from "@/components/news/lead-story";
import { ExchangeRatePanel } from "@/components/news/market-snapshot";
import { Panel } from "@/components/news/panel";
import { SectionHeader } from "@/components/news/section-header";
import { SpotlightCard } from "@/components/news/spotlight-card";
import { formatJst } from "@/lib/jst";
import { articleHref, categoryHref } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { getDb } from "@/server/db/client";
import { rankingPeriods } from "@/server/ranking/ranking-view";
import { listCategoriesWithArticles, listPublished, type ArticleCard } from "@/server/reading/reading";

export const metadata: Metadata = {
  title: "トップ",
  description: "ベトナムの産業・金融・法改正ニュースとマーケット概況を毎日お届けします。",
};

const timeLabel = (card: ArticleCard) => formatJst(card.publishedAt).replace(/^\d+年/, "");

/** The 新着 strip only shows an article published within this many hours. */
const NEW_WINDOW_HOURS = 6;
/** Headlines listed under the lead story, so it is as tall as the 主要ニュース column. */
const LEAD_RELATED = 3;
const TOP_STORIES = 6;
/** Category rows on the home page are three cards wide. */
const SECTION_CARDS = 3;

const newestFirst = (a: ArticleCard, b: ArticleCard) => b.publishedAt.getTime() - a.publishedAt.getTime();

/**
 * Home page (US-42): published articles only, newest original publish first,
 * built from DB metadata — no article body is read here (AC-42.08).
 * Exchange rates are live (US-69); stock indicators are hidden until a data
 * source exists (ASM-14). The access ranking is real (US-45, top 4).
 *
 * Each article appears once above the category rows: the lead, its related
 * headlines, the 新着 strip (only for a genuinely new article that is not the
 * lead) and 主要ニュース never repeat one another. A category row prefers
 * articles not shown above and tops up with them only to stay three wide.
 */
export default async function HomePage() {
  const ctx = { db: getDb(), now: new Date() };
  const latest = listPublished(ctx, { pageSize: 1 + 1 + LEAD_RELATED + TOP_STORIES }).cards;
  const lead = latest.find((card) => card.image) ?? latest[0];
  let rest = latest.filter((card) => card.id !== lead?.id);
  const newest = rest[0];
  const fresh = newest && ctx.now.getTime() - newest.publishedAt.getTime() <= NEW_WINDOW_HOURS * 60 * 60 * 1000 ? newest : undefined;
  if (fresh) rest = rest.slice(1);
  const related = rest.slice(0, LEAD_RELATED);
  const top = rest.slice(LEAD_RELATED, LEAD_RELATED + TOP_STORIES);
  const shown = new Set([lead, fresh, ...related, ...top].filter(Boolean).map((c) => c!.id));
  const sections = listCategoriesWithArticles(ctx)
    .filter((category) => category.total > 0)
    .map((category) => {
      const cards = listPublished(ctx, { categoryId: category.id, pageSize: SECTION_CARDS * 3 }).cards;
      const unseen = cards.filter((c) => !shown.has(c.id));
      const picked = [...unseen, ...cards.filter((c) => shown.has(c.id))].slice(0, SECTION_CARDS).sort(newestFirst);
      return { ...category, cards: picked };
    })
    .filter((section) => section.cards.length > 0);

  return (
    <SiteFrame activeHref="/">
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-gutter-md px-page-margin py-gutter-md">
        {fresh ? <BreakingBanner label="新着" title={fresh.title} href={articleHref(fresh.slug)} time={timeLabel(fresh)} /> : null}

        {!lead ? (
          <Panel className="items-center py-section text-center">
            <p className="font-title text-title-lg text-foreground">公開中の記事はまだありません。</p>
          </Panel>
        ) : (
          <div className="grid grid-cols-1 gap-gutter-md lg:grid-cols-12 lg:items-stretch">
            <div className="lg:col-span-5">
              <LeadStory
                className="h-full"
                href={articleHref(lead.slug)}
                category={lead.categoryName ?? ""}
                time={timeLabel(lead)}
                title={lead.title}
                dek={lead.sapo ?? undefined}
                image={lead.image ?? "semiconductorCleanroom"}
                imageAlt={lead.imageAlt}
                membersOnly
                unlocked={lead.badge === "unlocked"}
                related={related.map((card) => ({ href: articleHref(card.slug), text: card.title }))}
              />
            </div>

            <Panel className="flex flex-col lg:col-span-4">
              <SectionHeader title="主要ニュース" href={categoryHref(top[0]?.categorySlug ?? "economy")} linkLabel="一覧を見る" variant="plain" className="mb-gutter-sm" />
              <ul className="flex flex-1 flex-col divide-y divide-border">
                {top.map((item) => (
                  <li key={item.id} className="py-gutter-sm">
                    <ArticleRow
                      href={articleHref(item.slug)}
                      category={item.categoryName ?? ""}
                      time={timeLabel(item)}
                      title={item.title}
                      image={item.image ?? undefined}
                      imageAlt={item.imageAlt}
                      badge={item.badge}
                      size="md"
                    />
                  </li>
                ))}
              </ul>
            </Panel>

            <aside className="flex flex-col gap-gutter-md lg:col-span-3">
              <div className="hidden lg:block">
                <ExchangeRatePanel />
              </div>
              <AccessRanking periods={rankingPeriods(ctx.db)} />
            </aside>
          </div>
        )}

        {sections.map((section) => (
          <section key={section.id} className="hidden flex-col gap-gutter-sm lg:flex">
            <SectionHeader title={section.name} href={categoryHref(section.slug)} linkLabel={`${section.name}一覧へ`} />
            {section.cards.length === 1 ? (
              <LeadStory
                layout="split"
                headingLevel="h3"
                href={articleHref(section.cards[0].slug)}
                category={section.cards[0].topic ?? section.name}
                time={timeLabel(section.cards[0]).split(" ")[0]}
                title={section.cards[0].title}
                dek={section.cards[0].sapo ?? undefined}
                image={section.cards[0].image ?? "hcmcSkyline"}
                imageAlt={section.cards[0].imageAlt}
                membersOnly
                unlocked={section.cards[0].badge === "unlocked"}
              />
            ) : (
              <div className={cn("grid items-stretch gap-gutter-md", section.cards.length === 2 ? "grid-cols-2" : "grid-cols-3")}>
                {section.cards.map((card) => (
                  <SpotlightCard
                    key={card.id}
                    card={{
                      href: articleHref(card.slug),
                      category: card.topic ?? section.name,
                      date: timeLabel(card).split(" ")[0],
                      title: card.title,
                      excerpt: card.sapo ?? "",
                      image: card.image ?? "hcmcSkyline",
                      imageAlt: card.imageAlt,
                      badge: card.badge,
                    }}
                  />
                ))}
              </div>
            )}
          </section>
        ))}
      </main>
    </SiteFrame>
  );
}

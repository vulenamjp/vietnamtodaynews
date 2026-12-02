import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { param } from "@/components/admin/filter-bar";
import { CategoryView } from "@/components/category/category-view";
import { SiteFrame } from "@/components/layout/site-frame";
import { getHeaderAccount, getPromoCta } from "@/components/layout/site-header";
import { categoryHref } from "@/lib/routes";
import { getDb } from "@/server/db/client";
import { rankingPeriods } from "@/server/ranking/ranking-view";
import { categoryTopics, getCategoryBySlug, listPublished } from "@/server/reading/reading";

const PAGE_SIZE = 10;

export async function generateMetadata({ params }: PageProps<"/category/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const category = getCategoryBySlug({ db: getDb() }, slug);
  return { title: category?.name ?? "カテゴリ" };
}

/** Category page (US-42): published articles of one section, by sub-topic, paginated. */
export default async function CategoryPage({ params, searchParams }: PageProps<"/category/[slug]">) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = { db: getDb(), now: new Date() };
  const category = getCategoryBySlug(ctx, slug);
  if (!category) notFound();

  const topics = categoryTopics(ctx, category.id);
  const requested = param(sp.topic);
  const activeTopic = requested && topics.includes(requested) ? requested : null;
  const page = Math.max(1, Number(param(sp.page) ?? 1) || 1);

  const all = listPublished(ctx, { categoryId: category.id, pageSize: 1 });
  const result = listPublished(ctx, { categoryId: category.id, topic: activeTopic ?? undefined, page, pageSize: PAGE_SIZE });
  // The first card of the unfiltered first page is featured; it is not repeated in the list.
  const featured = page === 1 && !activeTopic ? (result.cards[0] ?? null) : null;

  return (
    <SiteFrame activeHref={categoryHref(category.slug)}>
      <CategoryView
        slug={category.slug}
        title={category.name}
        totalCount={all.total}
        topics={topics}
        activeTopic={activeTopic}
        featured={featured}
        articles={featured ? result.cards.slice(1) : result.cards}
        page={result.page}
        pageSize={PAGE_SIZE}
        filteredTotal={result.total}
        ranking={rankingPeriods(ctx.db, category.id)}
        promo={getPromoCta(await getHeaderAccount(), "電子版スタンダードなら会員限定記事がすべて読み放題です。")}
      />
    </SiteFrame>
  );
}

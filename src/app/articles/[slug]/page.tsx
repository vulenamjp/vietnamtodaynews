import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { after } from "next/server";

import { ArticleReaderView } from "@/components/article/article-reader-view";
import { ArticleTopBar, SaveButton, ShareButton } from "@/components/article/article-tools";
import { CommentsSection } from "@/components/comments/comments-section";
import { getCommentsSection } from "@/server/comments/comments";
import { MarketTicker } from "@/components/layout/market-ticker";
import { SiteFrame } from "@/components/layout/site-frame";
import { getHeaderAccount, getJoinCta, getNavItems, getPromoCta, SiteHeader } from "@/components/layout/site-header";
import { ArticleRow } from "@/components/news/article-row";
import { ExchangeRatePanel } from "@/components/news/market-snapshot";
import { Panel } from "@/components/news/panel";
import { SubscribeCta } from "@/components/news/subscribe-cta";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { formatJst } from "@/lib/jst";
import { articleHref, categoryHref } from "@/lib/routes";
import { getConfig } from "@/server/config";
import { getDb } from "@/server/db/client";
import { recordView } from "@/server/ranking/ranking";
import { articleJsonLd, articleMetadata, serializeJsonLd } from "@/server/seo/article-seo";
import { getArticlePage, getPublishedMeta, listPublished } from "@/server/reading/reading";
import { getCurrentActor, getRequestContext } from "@/server/request";

/**
 * Article page (US-40, US-41, US-47). Rendered per request for the current
 * reader: the full body or only the preview — the locked part is never in
 * the HTML or the RSC payload. Unpublished, scheduled and deleted articles
 * are 404 for everyone here (TRANS-19); editors use the editorial tools.
 */

export async function generateMetadata({ params }: PageProps<"/articles/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  // From DB metadata only (no body), and only for published articles.
  const article = getPublishedMeta({ db: getDb(), now: new Date() }, slug);
  return article ? articleMetadata(article, getConfig().appBaseUrl) : { title: "記事が見つかりません", robots: { index: false } };
}

export default async function ArticlePage({ params }: PageProps<"/articles/[slug]">) {
  const { slug } = await params;
  const ctx = await getRequestContext();
  const actor = await getCurrentActor();
  const article = await getArticlePage(ctx, actor, slug);
  if (!article) notFound();
  const seo = getPublishedMeta(ctx, slug);

  // Count the view after the response is sent (US-45); editorial roles and bots are skipped inside.
  after(() => recordView(ctx, { articleId: article.id, actor, ip: ctx.ip, userAgent: ctx.userAgent }));

  const path = articleHref(article.slug);
  const loginHref = `/login?next=${encodeURIComponent(path)}`;
  const save = { articleId: article.id, initialSaved: article.saved, signedIn: actor.kind === "user", loginHref };
  const related = article.categoryId ? listPublished(ctx, { categoryId: article.categoryId, pageSize: 3, excludeIds: [article.id] }).cards : [];
  const categoryLink = article.categorySlug ? categoryHref(article.categorySlug) : "/";
  const account = await getHeaderAccount();
  const promo = article.right.full ? null : getPromoCta(account, "電子版スタンダードなら半導体・金融・法改正の独占分析記事がすべて読み放題です。");

  return (
    <SiteFrame
      activeHref={article.categorySlug ? categoryLink : undefined}
      ticker={<MarketTicker className="hidden lg:block" />}
      header={
        <>
          <SiteHeader activeHref={categoryLink} className="hidden lg:block" />
          <ArticleTopBar activeHref={categoryLink} account={account} navItems={getNavItems()} join={getJoinCta(account)} path={path} save={save} className="lg:hidden" />
        </>
      }
    >
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-gutter-md px-page-margin py-gutter-md">
        {/* NewsArticle structured data: metadata only, never the body (AC-44.02). */}
        {seo ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(articleJsonLd(seo, ctx.config.appBaseUrl)) }} /> : null}
        <Breadcrumb className="hidden lg:block">
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink render={<Link href="/" />}>トップ</BreadcrumbLink>
            </BreadcrumbItem>
            {article.categorySlug ? (
              <>
                <BreadcrumbSeparator />
                <BreadcrumbItem>
                  <BreadcrumbLink render={<Link href={categoryLink} />}>{article.categoryName}</BreadcrumbLink>
                </BreadcrumbItem>
              </>
            ) : null}
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>記事詳細</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>

        <div className="grid grid-cols-1 items-start gap-gutter-md lg:grid-cols-12">
          <div className="lg:col-span-8">
            <ArticleReaderView
              article={{
                categoryName: article.categoryName,
                title: article.title,
                publishedLabel: formatJst(article.originalPublishedAt),
                updatedLabel: article.updatedAt && article.updatedAt.getTime() - article.originalPublishedAt.getTime() > 60_000 ? formatJst(article.updatedAt) : null,
                readingMinutes: article.readingTimeMinutes,
                sapo: article.sapo,
                cover: article.cover,
                authorLabel: article.authorLabel,
                html: article.html,
                badge: article.unlocked ? "unlocked" : "members",
                paywalled: Boolean(article.preview),
                cta: article.cta ?? undefined,
                loginHref,
              }}
              tools={
                <span className="hidden items-center gap-gutter-xs lg:flex">
                  <SaveButton {...save} />
                  <ShareButton path={path} />
                </span>
              }
            />
            <CommentsSection section={getCommentsSection(ctx, actor, article.id)} maxChars={ctx.config.comments.maxChars} loginHref={`${loginHref}%23comments`} />
          </div>

          <aside className="flex flex-col gap-gutter-md lg:col-span-4">
            <div className="hidden lg:block">
              <ExchangeRatePanel />
            </div>
            {related.length > 0 ? (
              <Panel className="flex flex-col gap-gutter-sm">
                <h2 className="border-b border-border pb-gutter-sm font-title text-title-lg text-foreground">あわせて読みたい</h2>
                <ul className="flex flex-col divide-y divide-border">
                  {related.map((item) => (
                    <li key={item.id} className="py-gutter-sm">
                      <ArticleRow
                        href={articleHref(item.slug)}
                        category={item.topic ?? item.categoryName ?? ""}
                        time={formatJst(item.publishedAt)}
                        title={item.title}
                        image={item.image ?? undefined}
                        imageAlt={item.imageAlt}
                        badge={item.badge}
                        size="sm"
                      />
                    </li>
                  ))}
                </ul>
              </Panel>
            ) : null}
            {promo ? <SubscribeCta {...promo} cta={article.cta === "renew" ? "プランを更新する" : promo.cta} /> : null}
          </aside>
        </div>
      </main>
    </SiteFrame>
  );
}

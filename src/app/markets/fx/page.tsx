import type { Metadata } from "next";

import { SiteFrame } from "@/components/layout/site-frame";
import { AccessRanking } from "@/components/news/access-ranking";
import { ArticleRow } from "@/components/news/article-row";
import { Panel } from "@/components/news/panel";
import { SectionHeader } from "@/components/news/section-header";
import { Figure } from "@/components/news/typography";
import { formatJst } from "@/lib/jst";
import { articleHref, categoryHref } from "@/lib/routes";
import { getDb } from "@/server/db/client";
import { readRateSet } from "@/server/fx/exchange-rates";
import { CURRENCY_NAMES, fxMatrix, fxSourceNote } from "@/server/fx/market-view";
import { rankingPeriods } from "@/server/ranking/ranking-view";
import { getCategoryBySlug, listPublished } from "@/server/reading/reading";

/** Articles listed under the table: マーケット first, topped up with the latest from other sections. */
const NEWS_COUNT = 5;

export const metadata: Metadata = {
  title: "為替レート比較",
  description: "日本円・米ドル・ユーロ・ベトナムドンの相互換算レート（参考中値）を一覧で確認できます。",
};

/**
 * Exchange-rate comparison table (US-70). Rendered from the stored rate set
 * only; the page never calls Frankfurter (AC-69.04).
 */
export default function FxComparisonPage() {
  const db = getDb();
  const ctx = { db, now: new Date() };
  const set = readRateSet(db);
  const note = fxSourceNote(set);

  const markets = getCategoryBySlug(ctx, "markets");
  const marketCards = markets ? listPublished(ctx, { categoryId: markets.id, pageSize: NEWS_COUNT }).cards : [];
  const news = [
    ...marketCards,
    ...listPublished(ctx, { pageSize: NEWS_COUNT, excludeIds: marketCards.map((c) => c.id) }).cards,
  ].slice(0, NEWS_COUNT);

  return (
    <SiteFrame activeHref="/markets/fx">
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-gutter-md px-page-margin py-gutter-md">
        <header className="flex flex-col gap-gutter-xs border-b border-border pb-gutter-sm">
          <h1 className="font-headline text-display-lg-mobile text-foreground lg:text-headline-lg">為替レート比較</h1>
          <p className="font-body text-body-md text-on-surface-variant">日本円・米ドル・ユーロ・ベトナムドンの相互換算レートです。</p>
        </header>

        {!set ? (
          <Panel className="items-center py-section text-center">
            <p className="font-body text-body-md text-foreground">為替レートを取得できていません。しばらくしてから再度ご確認ください。</p>
          </Panel>
        ) : (
          <Panel className="gap-gutter-sm">
            <p className="font-body text-body-md text-foreground">
              表の見方：<strong>左の通貨1単位あたりの、上の通貨の金額</strong>です。下段は前日比です。
            </p>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[36rem] border-collapse text-right">
                <caption className="sr-only">為替レート比較表（行の通貨1単位あたり、列の通貨での金額）</caption>
                <thead>
                  <tr className="border-b border-border">
                    <th scope="col" className="sticky left-0 bg-surface-lowest py-gutter-sm pr-gutter-sm text-left font-label text-label-md text-on-surface-variant">
                      1単位 ＼ 換算先
                    </th>
                    {fxMatrix(set)[0].cells.map((cell) => (
                      <th key={cell.to} scope="col" className="px-gutter-sm py-gutter-sm font-label text-label-lg text-foreground">
                        {cell.to}
                        <span className="block font-body text-label-md text-on-surface-variant">{CURRENCY_NAMES[cell.to]}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {fxMatrix(set).map((row) => (
                    <tr key={row.from} className="border-b border-border last:border-b-0">
                      <th scope="row" className="sticky left-0 bg-surface-lowest py-gutter-sm pr-gutter-sm text-left font-label text-label-lg text-foreground">
                        1 {row.from}
                        <span className="block font-body text-label-md text-on-surface-variant">{CURRENCY_NAMES[row.from]}</span>
                      </th>
                      {row.cells.map((cell) =>
                        cell.value === null ? (
                          <td key={cell.to} className="px-gutter-sm py-gutter-sm text-on-surface-variant">
                            —
                          </td>
                        ) : (
                          <td key={cell.to} className="px-gutter-sm py-gutter-sm">
                            <Figure className="block">{cell.value}</Figure>
                            <Figure tone={!cell.change || cell.change.direction === "flat" ? "muted" : cell.change.direction} className="block">
                              {cell.change?.pct ?? "—"}
                            </Figure>
                          </td>
                        )
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="font-body text-label-md text-on-surface-variant">
              {note}。各国中央銀行などの公表値をもとにした参考中値で、金融機関の売買レートとは異なります。
            </p>
          </Panel>
        )}

        <div className="grid grid-cols-1 gap-gutter-md lg:grid-cols-12 lg:items-start">
          {news.length > 0 ? (
            <Panel className="lg:col-span-8">
              <SectionHeader
                title="マーケット関連ニュース"
                href={markets ? categoryHref(markets.slug) : "/"}
                linkLabel={markets ? `${markets.name}一覧へ` : "トップへ"}
                variant="plain"
                className="mb-gutter-sm"
              />
              <ul className="flex flex-col divide-y divide-border">
                {news.map((card) => (
                  <li key={card.id} className="py-gutter-sm">
                    <ArticleRow
                      href={articleHref(card.slug)}
                      category={card.categoryName ?? ""}
                      time={formatJst(card.publishedAt).replace(/^\d+年/, "")}
                      title={card.title}
                      image={card.image ?? undefined}
                      imageAlt={card.imageAlt}
                      badge={card.badge}
                      size="md"
                    />
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
          <div className={news.length > 0 ? "lg:col-span-4" : "lg:col-span-12"}>
            <AccessRanking periods={rankingPeriods(db)} />
          </div>
        </div>
      </main>
    </SiteFrame>
  );
}

import { ArticleHtml } from "@/components/article/article-html";
import { CoverImage } from "@/components/article/cover-image";
import { Paywall, type PaywallCta } from "@/components/article/paywall";
import { ReaderProvider } from "@/components/article/reader-context";
import { FontSizeToggle } from "@/components/article/reader-actions";
import { FreeForNowBadge, MembersBadge } from "@/components/news/members-badge";
import { Panel } from "@/components/news/panel";
import { DisplayHeading, Eyebrow, Figure } from "@/components/news/typography";

export type ReaderArticle = {
  categoryName: string | null;
  title: string;
  /** Already formatted, e.g. `2026年11月30日 09:05`. */
  publishedLabel: string | null;
  updatedLabel?: string | null;
  readingMinutes: number | null;
  sapo: string | null;
  cover: { url: string; alt: string; caption: string | null } | null;
  authorLabel: string;
  /** Sanitized HTML: the full body or the preview only. */
  html: string;
  /** "members" → 会員限定, "unlocked" → 期間限定で無料公開中. */
  badge: "members" | "unlocked";
  /** True when `html` is only the preview. */
  paywalled: boolean;
  /** Paywall variant for this reader (default: sign up / log in). */
  cta?: PaywallCta;
  loginHref?: string;
};

/**
 * The reader's article layout from real data (US-31 preview, US-40/41 in
 * Phase 4). Pure presentation: what to show is decided on the server.
 */
export function ArticleReaderView({ article, tools }: { article: ReaderArticle; tools?: React.ReactNode }) {
  return (
    <ReaderProvider>
      <Panel className="flex flex-col gap-gutter-md lg:p-gutter-lg">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-gutter-sm">
            {article.categoryName ? <Eyebrow>{article.categoryName}</Eyebrow> : null}
            {article.badge === "unlocked" ? <FreeForNowBadge /> : <MembersBadge />}
          </div>
          <div className="flex items-center gap-gutter-md">
            {article.publishedLabel ? <Figure tone="muted">{article.publishedLabel}</Figure> : null}
            {article.readingMinutes ? (
              <Eyebrow tone="muted" className="hidden sm:inline">
                読了目安 {article.readingMinutes}分
              </Eyebrow>
            ) : null}
          </div>
        </div>

        <DisplayHeading>{article.title}</DisplayHeading>
        {article.updatedLabel ? <p className="font-label text-label-md text-on-surface-variant">更新：{article.updatedLabel}</p> : null}

        <div className="flex items-center justify-between gap-gutter-sm border-y border-border py-gutter-sm">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <span className="font-label text-label-md text-on-surface-variant">{article.authorLabel}</span>
            {tools}
          </div>
          <FontSizeToggle />
        </div>

        {article.cover ? (
          <figure className="flex flex-col gap-gutter-xs">
            <CoverImage url={article.cover.url} alt={article.cover.alt} />
            {article.cover.caption ? <figcaption className="font-label text-label-md text-on-surface-variant">{article.cover.caption}</figcaption> : null}
          </figure>
        ) : null}

        {article.sapo ? <p className="font-body text-body-lg text-on-surface-variant">{article.sapo}</p> : null}

        <ArticleHtml html={article.html} />
        {article.paywalled ? <Paywall cta={article.cta} loginHref={article.loginHref} /> : null}
      </Panel>
    </ReaderProvider>
  );
}

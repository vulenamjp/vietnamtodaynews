import "server-only";

import type { Metadata } from "next";

/**
 * Structured data and <head> tags for paywalled articles (US-44).
 *
 * The JSON-LD never carries the body (no `articleBody`, AC-44.02).
 * `isAccessibleForFree` is false with `hasPart` pointing at the paywall
 * element, except while the article is in its unlock window (AC-44.03/04).
 * This depends only on the article, never on who is reading: crawlers get
 * exactly what anonymous readers get (DEC-14).
 */

export const PAYWALL_SELECTOR = ".article-paywall";

export type SeoArticle = {
  slug: string;
  title: string;
  sapo: string | null;
  categoryName: string | null;
  coverUrl: string | null;
  coverAlt: string | null;
  authorName: string;
  publishedAt: Date;
  modifiedAt: Date | null;
  unlocked: boolean;
};

export const absoluteUrl = (baseUrl: string, path: string) => (/^https?:\/\//.test(path) ? path : `${baseUrl}${path.startsWith("/") ? "" : "/"}${path}`);
export const articleUrl = (baseUrl: string, slug: string) => `${baseUrl}/articles/${encodeURIComponent(slug)}`;

export function articleJsonLd(article: SeoArticle, baseUrl: string) {
  const url = articleUrl(baseUrl, article.slug);
  return {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
    url,
    headline: article.title,
    description: article.sapo ?? undefined,
    image: article.coverUrl ? [absoluteUrl(baseUrl, article.coverUrl)] : undefined,
    author: [{ "@type": "Person", name: article.authorName }],
    publisher: { "@type": "Organization", name: "Vietnam Today News", url: baseUrl },
    datePublished: article.publishedAt.toISOString(),
    dateModified: (article.modifiedAt ?? article.publishedAt).toISOString(),
    articleSection: article.categoryName ?? undefined,
    isAccessibleForFree: article.unlocked,
    ...(article.unlocked
      ? {}
      : { hasPart: { "@type": "WebPageElement", isAccessibleForFree: false, cssSelector: PAYWALL_SELECTOR } }),
  };
}

/** Safe to put inside <script type="application/ld+json">: no "<" can close the tag. */
export const serializeJsonLd = (data: unknown) => JSON.stringify(data).replace(/</g, "\\u003c");

export function articleMetadata(article: SeoArticle, baseUrl: string): Metadata {
  const url = articleUrl(baseUrl, article.slug);
  const images = article.coverUrl ? [{ url: absoluteUrl(baseUrl, article.coverUrl), alt: article.coverAlt ?? article.title }] : undefined;
  return {
    title: article.title,
    description: article.sapo ?? undefined,
    alternates: { canonical: url },
    openGraph: {
      type: "article",
      url,
      title: article.title,
      description: article.sapo ?? undefined,
      siteName: "Vietnam Today News",
      locale: "ja_JP",
      images,
      publishedTime: article.publishedAt.toISOString(),
      modifiedTime: (article.modifiedAt ?? article.publishedAt).toISOString(),
      section: article.categoryName ?? undefined,
      authors: [article.authorName],
    },
    twitter: {
      card: images ? "summary_large_image" : "summary",
      title: article.title,
      description: article.sapo ?? undefined,
      images: images?.map((i) => i.url),
    },
  };
}

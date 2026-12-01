import "server-only";

import { eq } from "drizzle-orm";

import { createArticle, submitForReview, type ArticleInput } from "@/server/articles/articles";
import { uploadImage } from "@/server/articles/media";
import { articles, type Article } from "@/server/db/schema";
import type { Harness } from "@/server/testing/test-context";

/** TEST DATA ONLY — article builders shared by the article test suites. */

let imageCounter = 0;
export const pngBytes = () => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ++imageCounter % 256, Math.floor(imageCounter / 256), 2, 3]);

export async function fullArticleInput(h: Harness, slug: string, extra: Partial<ArticleInput> = {}): Promise<ArticleInput> {
  const cover = await uploadImage(h.ctx(), h.as("reporter1@test.local"), pngBytes());
  return {
    title: `記事 ${slug}`,
    slug,
    categoryId: "cat-economy",
    sapo: "リード文",
    coverImageUrl: cover.url,
    coverImageAlt: "説明",
    body: "<h2>見出し</h2><p>本文の段落です。</p>",
    ...extra,
  };
}

/**
 * Creates an article through the real services and, for later states, sets
 * the status directly (the publishing services are tested on their own).
 */
export async function makeArticle(h: Harness, owner: string, slug: string, status: Article["status"] = "draft", extra: Partial<ArticleInput> = {}) {
  const { id } = await createArticle(h.ctx(), h.as(owner), await fullArticleInput(h, slug, extra));
  if (status === "in_review") {
    await submitForReview(h.ctx(), h.as(owner), id);
  } else if (status !== "draft") {
    const published = status === "published" || status === "unpublished";
    h.db
      .update(articles)
      .set({
        status,
        slugLocked: published,
        originalPublishedAt: published ? h.now : null,
        publishedAt: published ? h.now : null,
        scheduledAt: status === "scheduled" ? new Date(h.now.getTime() + 24 * 60 * 60 * 1000) : null,
      })
      .where(eq(articles.id, id))
      .run();
  }
  return id;
}

export const articleRow = (h: Harness, id: string) => h.db.select().from(articles).where(eq(articles.id, id)).get()!;

import "server-only";

import { randomInt } from "node:crypto";

import { eq } from "drizzle-orm";

import type { Db } from "@/server/db/client";
import { articles, categories } from "@/server/db/schema";

/**
 * Article URLs: `/articles/{category}-{words}-{publicId}`, for example
 * `/articles/economy-land-law-housing-k3x9q2ab` (decision 2026-11-30).
 *
 * - The author types only the words part; the system adds the category slug
 *   and the article's public id.
 * - While the article has never been published, the slug follows the current
 *   category and words. From the first publish on it is frozen (DEC-20),
 *   even if a later revision moves the article to another category.
 * - The public id makes every slug unique, so the same words may be reused.
 */

const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
export const PUBLIC_ID_LENGTH = 8;

/** Random 8-character id; retried on the (very unlikely) collision. */
export function newPublicId(db: Pick<Db, "select">): string {
  for (let attempt = 0; attempt < 10; attempt++) {
    let id = "";
    for (let i = 0; i < PUBLIC_ID_LENGTH; i++) id += ALPHABET[randomInt(ALPHABET.length)];
    if (!db.select({ id: articles.id }).from(articles).where(eq(articles.publicId, id)).get()) return id;
  }
  throw new Error("Could not allocate a unique public id");
}

export function composeSlug(categorySlug: string | null | undefined, words: string, publicId: string): string {
  return [categorySlug, words, publicId].filter(Boolean).join("-");
}

export function categorySlugOf(db: Pick<Db, "select">, categoryId: string | null): string | null {
  if (!categoryId) return null;
  return db.select({ slug: categories.slug }).from(categories).where(eq(categories.id, categoryId)).get()?.slug ?? null;
}

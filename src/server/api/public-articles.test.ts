import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { getPublicArticle, listPublicArticles } from "@/server/api/public-articles";
import { setUnlockWindow } from "@/server/articles/publishing";
import { hitRateLimit } from "@/server/rate-limit";
import { articleRow, makeArticle } from "@/server/testing/article-fixtures";
import { createHarness, MINUTE, type Harness } from "@/server/testing/test-context";

let h: Harness;
beforeEach(async () => {
  h = await createHarness();
});
afterEach(() => h.close());

const MARKER = "LOCKED-SECTION-MARKER-7f3a";
const body = `<p>${"前文。".repeat(40)}</p><p>${MARKER}</p>`;

async function publishedAt(slug: string, minutesAgo: number, extra = {}) {
  h.advance(-minutesAgo * MINUTE);
  const id = await makeArticle(h, "reporter1@test.local", slug, "published", { body, ...extra });
  h.advance(minutesAgo * MINUTE);
  return id;
}

describe("US-68 public read-only article API", () => {
  it("AC-68.01 only published articles, newest original publish first, paginated", async () => {
    const older = await publishedAt("older-news", 120);
    const newer = await publishedAt("newer-news", 10);
    for (const status of ["draft", "scheduled", "unpublished", "in_review"] as const) await makeArticle(h, "reporter1@test.local", `hidden-${status.replace("_", "-")}`, status);
    const list = listPublicArticles(h.ctx(), {});
    expect(list.total).toBe(2);
    expect(list.items.map((i) => i.slug)).toEqual([articleRow(h, newer).slug, articleRow(h, older).slug]);
    expect(list.pageSize).toBe(20);

    const page2 = listPublicArticles(h.ctx(), { page: "2", pageSize: "1" });
    expect(page2.items.map((i) => i.slug)).toEqual([articleRow(h, older).slug]);
    expect(listPublicArticles(h.ctx(), { pageSize: "500" }).pageSize).toBe(50);
    expect(() => listPublicArticles(h.ctx(), { page: "0" })).toThrow(expect.objectContaining({ code: "validation" }));
  });

  it("AC-68.02 filters by category slug and title keyword together", async () => {
    await publishedAt("rate-economy", 5, { title: "金利の行方", categoryId: "cat-economy" });
    await publishedAt("rate-markets", 5, { title: "金利と株価", categoryId: "cat-markets" });
    await publishedAt("other-economy", 5, { title: "貿易収支", categoryId: "cat-economy" });
    const list = listPublicArticles(h.ctx(), { category: "economy", q: "金利" });
    expect(list.items.map((i) => i.title)).toEqual(["金利の行方"]);
    expect(list.items.every((i) => i.category?.slug === "economy")).toBe(true);
    expect(listPublicArticles(h.ctx(), { category: "no-such" }).total).toBe(0);
  });

  it("AC-68.03 the detail is metadata only, never the body", async () => {
    const id = await publishedAt("restricted-story", 5);
    const slug = articleRow(h, id).slug;
    const detail = getPublicArticle(h.ctx(), slug)!;
    expect(detail).toMatchObject({ slug, url: `http://localhost:3000/articles/${slug}`, isAccessibleForFree: false, category: { slug: "economy" } });
    expect(Object.keys(detail).sort()).toEqual(["category", "coverImage", "isAccessibleForFree", "publishedAt", "sapo", "slug", "title", "topic", "updatedAt", "url"]);
    expect(detail.coverImage?.url).toMatch(/^http:\/\/localhost:3000\/media\//);
    expect(JSON.stringify(detail)).not.toContain(MARKER);
    expect(JSON.stringify(listPublicArticles(h.ctx(), {}))).not.toContain(MARKER);
  });

  it("isAccessibleForFree follows the unlock window", async () => {
    const id = await publishedAt("unlocked-story", 5);
    setUnlockWindow(h.ctx(), h.as("admin1@test.local"), id, { duration: "24h", startsAt: h.now });
    expect(getPublicArticle(h.ctx(), articleRow(h, id).slug)?.isAccessibleForFree).toBe(true);
  });

  it("AC-68.04 non-published articles are not found", async () => {
    for (const status of ["draft", "scheduled", "unpublished", "deleted"] as const) {
      const id = await makeArticle(h, "reporter1@test.local", `gone-${status}`, status);
      expect(getPublicArticle(h.ctx(), articleRow(h, id).slug)).toBeNull();
    }
    expect(getPublicArticle(h.ctx(), "no-such-slug")).toBeNull();
  });

  it("AC-68.05 60 requests per minute per key, then Retry-After", () => {
    const hit = () => hitRateLimit(h.db, "api:ip:203.0.113.9", 60, MINUTE, h.now);
    for (let i = 0; i < 60; i++) expect(hit().allowed).toBe(true);
    const refused = hit();
    expect(refused).toEqual({ allowed: false, retryAfterSeconds: 60 });
    expect(hitRateLimit(h.db, "api:ip:203.0.113.10", 60, MINUTE, h.now).allowed).toBe(true);
    h.advance(MINUTE);
    expect(hit().allowed).toBe(true);
  });
});

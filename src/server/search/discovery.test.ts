import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createRevision, deleteArticle, submitRevision, updateRevision } from "@/server/articles/articles";
import { approveArticle, approveRevision, publishArticle, publishRevision, setUnlockWindow, unpublishArticle } from "@/server/articles/publishing";
import { listAuditLog } from "@/server/audit/audit-log";
import { articles, articleViews } from "@/server/db/schema";
import { getRanking, isKnownBot, recordView } from "@/server/ranking/ranking";
import { processIndexQueue } from "@/server/search/index-events";
import { buildExcerpt, searchContent, searchTitles } from "@/server/search/search";
import { articleJsonLd, articleMetadata, PAYWALL_SELECTOR, serializeJsonLd } from "@/server/seo/article-seo";
import { getPublishedMeta } from "@/server/reading/reading";
import { listNewsSitemapEntries, listSitemapEntries, renderNewsSitemap } from "@/server/seo/sitemaps";
import { makeArticle } from "@/server/testing/article-fixtures";
import { createHarness, MINUTE, type Harness } from "@/server/testing/test-context";
import { parseJstInput } from "@/lib/jst";

let h: Harness;
beforeEach(async () => {
  h = await createHarness({ now: parseJstInput("2026-11-30T12:00")! });
});
afterEach(() => h.close());

const HOUR = 60 * MINUTE;
const REV = "reviewer1@test.local";
const index = () => processIndexQueue({ db: h.db, contentStore: h.contentStore });
const slugOf = (id: string) => h.db.select({ slug: articles.slug }).from(articles).where(eq(articles.id, id)).get()!.slug;

/** Draft → in review → approved → published through the real services, then indexed. */
async function publish(words: string, extra: Parameters<typeof makeArticle>[4] = {}, at?: string) {
  if (at) h.setNow(parseJstInput(at)!);
  const id = await makeArticle(h, "reporter1@test.local", words, "in_review", extra);
  approveArticle(h.ctx(), h.as(REV), id);
  publishArticle(h.ctx(), h.as(REV), id);
  await index();
  return id;
}

const MARKER = "ロックマーカー文字列";
const lockedBody = `<p>${"前半の本文です。".repeat(10)}</p><p>${"後半の本文です。".repeat(40)}${MARKER}がここにある。</p>`;
const titlesOf = (r: { hits: { title: string }[] }) => r.hits.map((x) => x.title);

describe("US-46 title search", () => {
  it("AC-46.01/03 everyone finds a published title by a Japanese substring", async () => {
    await publish("t-hit", { title: "ベトナム半導体戦略が本格始動" });
    for (const actor of [h.anonymous, h.as("member_free@test.local"), h.as("member_active@test.local"), h.as(REV)]) {
      void actor; // title search needs no actor at all
      expect(titlesOf(searchTitles(h.ctx(), { q: "導体戦" }))).toEqual(["ベトナム半導体戦略が本格始動"]);
    }
  });

  it("AC-46.02/04/05 titles only, published only, no body excerpt", async () => {
    await publish("t-body", { title: "ニュース", body: `<p>キーワード潜伏 ${MARKER}</p>` });
    await makeArticle(h, "reporter1@test.local", "t-draft", "draft", { title: "キーワード潜伏の下書き" });
    const result = searchTitles(h.ctx(), { q: "キーワード潜伏" });
    expect(result.total).toBe(0);
    const all = searchTitles(h.ctx(), { q: "ニュース" });
    expect(JSON.stringify(all)).not.toContain(MARKER);
    expect(all.hits[0]).not.toHaveProperty("excerptHtml");
  });

  it("AC-46.06/07/08 category and date filters, pagination, newest first", async () => {
    for (let i = 0; i < 6; i++) {
      await publish(`p-${i}`, { title: `経済ニュース${i}`, categoryId: i % 2 ? "cat-economy" : "cat-technology" }, `2026-11-${String(20 + i).padStart(2, "0")}T09:00`);
    }
    h.setNow(parseJstInput("2026-11-30T12:00")!);
    const filtered = searchTitles(h.ctx(), { q: "経済ニュース", categoryId: "cat-economy", from: "2026-11-21", to: "2026-11-23" });
    expect(titlesOf(filtered)).toEqual(["経済ニュース3", "経済ニュース1"]);
    const pages = [1, 2, 3].map((page) => titlesOf(searchTitles(h.ctx(), { q: "経済ニュース", page, pageSize: 2 })));
    expect(pages.flat()).toEqual(["経済ニュース5", "経済ニュース4", "経済ニュース3", "経済ニュース2", "経済ニュース1", "経済ニュース0"]);
  });

  it("an empty query is a validation error", () => {
    expect(() => searchTitles(h.ctx(), { q: "  " })).toThrow(expect.objectContaining({ code: "validation" }));
  });
});

describe("US-48 content search", () => {
  it.each(["member_active@test.local", "sysadmin1@test.local", "admin1@test.local", "reviewer1@test.local", "reporter2@test.local"])(
    "AC-48.01/04/06 %s finds body-only and title+body matches by a mid-sentence substring",
    async (email) => {
      await publish("c-hit", { title: "無関係な見出し", body: "<p>ハノイの地下鉄計画が進んでいる。</p>" });
      await publish("c-title", { title: "地下鉄計画の全容", body: "<p>地下鉄計画を解説する。</p>" });
      const result = searchContent(h.ctx(), h.as(email), { q: "下鉄計" });
      expect(new Set(titlesOf(result))).toEqual(new Set(["無関係な見出し", "地下鉄計画の全容"]));
    }
  );

  it.each([null, "member_free@test.local", "member_pending@test.local", "member_expired@test.local", "member_cancelled@test.local"])(
    "AC-48.03 / AC-47.09 %s gets 403 + audit and no data",
    async (email) => {
      await publish("c-hit", { body: lockedBody });
      const before = listAuditLog(h.db, { result: "denied" }).total;
      expect(() => searchContent(h.ctx(), email ? h.as(email) : h.anonymous, { q: MARKER })).toThrow(expect.objectContaining({ code: "forbidden" }));
      expect(listAuditLog(h.db, { result: "denied" }).total).toBe(before + 1);
    }
  );

  it("AC-48.05 excerpts surround the keyword and highlight it, escaped", () => {
    expect(buildExcerpt("前置きのテキスト。ここに地下鉄がある。後ろの文。", "地下鉄", 5, 5)).toBe("…ト。ここに<mark>地下鉄</mark>がある。後…");
    // Text is escaped before highlighting, so stored text can never inject markup.
    expect(buildExcerpt("a<b>地下鉄</b>", "地下鉄", 3, 4)).toBe("…&lt;b&gt;<mark>地下鉄</mark>&lt;/b&gt;");
  });

  it("AC-48.07 filters, sort by relevance or newest, pagination", async () => {
    // Bodies of similar length, so BM25 ranks by how often / where the keyword appears.
    await publish("old-one", { title: "a", body: "<p>今日は天気が良いので公園を散歩した。半導体の話は少しだけ。</p>", categoryId: "cat-technology" }, "2026-11-20T09:00");
    await publish("new-one", { title: "b 半導体特集", body: "<p>半導体の現状、半導体の課題、半導体の将来、半導体の人材。</p>", categoryId: "cat-technology" }, "2026-11-25T09:00");
    await publish("other-cat", { title: "c", body: "<p>半導体</p>", categoryId: "cat-economy" }, "2026-11-26T09:00");
    const actor = h.as("member_active@test.local");
    expect(titlesOf(searchContent(h.ctx(), actor, { q: "半導体", categoryId: "cat-technology", sort: "newest" }))).toEqual(["b 半導体特集", "a"]);
    expect(titlesOf(searchContent(h.ctx(), actor, { q: "半導体", from: "2026-11-24", sort: "newest" }))).toEqual(["c", "b 半導体特集"]);
    expect(searchContent(h.ctx(), actor, { q: "半導体", sort: "relevance", categoryId: "cat-technology" }).hits[0].title).toBe("b 半導体特集");
    const pages = [1, 2].map((page) => titlesOf(searchContent(h.ctx(), actor, { q: "半導体", sort: "newest", page, pageSize: 2 })));
    expect(pages.flat()).toEqual(["c", "b 半導体特集", "a"]);
  });

  it("AC-48.08 indexed on publish and on revision publish (old words removed)", async () => {
    const id = await makeArticle(h, "reporter1@test.local", "c-new", "in_review", { body: "<p>古い単語グアバ</p>" });
    const actor = h.as("member_active@test.local");
    expect(searchContent(h.ctx(), actor, { q: "グアバ" }).total).toBe(0);
    approveArticle(h.ctx(), h.as(REV), id);
    publishArticle(h.ctx(), h.as(REV), id);
    await index();
    expect(searchContent(h.ctx(), actor, { q: "グアバ" }).total).toBe(1);

    createRevision(h.ctx(), h.as("reporter1@test.local"), id);
    await updateRevision(h.ctx(), h.as("reporter1@test.local"), id, { body: "<p>新しい単語マンゴスチン</p>" });
    await submitRevision(h.ctx(), h.as("reporter1@test.local"), id);
    approveRevision(h.ctx(), h.as(REV), id);
    publishRevision(h.ctx(), h.as(REV), id);
    await index();
    expect(searchContent(h.ctx(), actor, { q: "マンゴスチン" }).total).toBe(1);
    expect(searchContent(h.ctx(), actor, { q: "グアバ" }).total).toBe(0);
  });

  it("AC-48.09 removed at once on unpublish and on delete", async () => {
    const a = await publish("c-unpub", { body: "<p>ドラゴンフルーツ</p>" });
    const b = await publish("c-del", { body: "<p>ドラゴンフルーツ</p>" });
    const actor = h.as("admin1@test.local");
    expect(searchContent(h.ctx(), actor, { q: "ドラゴン" }).total).toBe(2);
    unpublishArticle(h.ctx(), h.as(REV), a, "訂正");
    expect(searchContent(h.ctx(), actor, { q: "ドラゴン" }).total).toBe(1);
    deleteArticle(h.ctx(), h.as("admin1@test.local"), b);
    expect(searchContent(h.ctx(), actor, { q: "ドラゴン" }).total).toBe(0);
  });

  it("AC-48.10 no route returns the locked marker to people without rights", async () => {
    await publish("c-lock", { title: "ロック記事", body: lockedBody });
    expect(JSON.stringify(searchTitles(h.ctx(), { q: "ロック記事" }))).not.toContain(MARKER);
    expect(() => searchContent(h.ctx(), h.anonymous, { q: MARKER })).toThrow();
    // While a member with rights does find it:
    expect(searchContent(h.ctx(), h.as("member_active@test.local"), { q: MARKER }).hits[0].excerptHtml).toContain(`<mark>${MARKER}</mark>`);
  });

  it("short (1–2 character) keywords still work", async () => {
    await publish("c-short", { body: "<p>米国と日本</p>" });
    expect(searchContent(h.ctx(), h.as("reviewer1@test.local"), { q: "米国" }).total).toBe(1);
  });
});

describe("US-45 access ranking", () => {
  const ctx = () => h.ctx();
  const view = (articleId: string, actor = h.anonymous, ip = "203.0.113.1", ua = "Mozilla/5.0 Chrome") => recordView(ctx(), { articleId, actor, ip, userAgent: ua });
  const viewCount = (id: string) => h.db.select().from(articleViews).where(eq(articleViews.articleId, id)).all().length;

  it("AC-45.01/02 one view per visitor per article per hour", async () => {
    const id = await publish("r-one");
    expect([view(id), view(id), view(id)]).toEqual([true, false, false]);
    h.advance(HOUR);
    expect(view(id)).toBe(true);
    expect(viewCount(id)).toBe(2);
    expect(view(id, h.anonymous, "203.0.113.2")).toBe(true); // another visitor
  });

  it("AC-45.03/04 editorial roles and known bots are not counted", async () => {
    const id = await publish("r-one");
    for (const email of ["sysadmin1@test.local", "admin1@test.local", "reviewer1@test.local", "reporter1@test.local"]) expect(view(id, h.as(email))).toBe(false);
    expect(view(id, h.anonymous, "1.1.1.1", "Mozilla/5.0 (compatible; Googlebot/2.1)")).toBe(false);
    expect(view(id, h.anonymous, "1.1.1.1", "Mozilla/5.0 (compatible; bingbot/2.0)")).toBe(false);
    expect(isKnownBot("Mozilla/5.0 (Windows NT 10.0) Chrome/142")).toBe(false);
    expect(viewCount(id)).toBe(0);
  });

  it("AC-45.05/06 24-hour and 7-day windows; top 4 by views", async () => {
    const ids = [];
    for (let i = 0; i < 5; i++) ids.push(await publish(`r-${i}`, { title: `記事${i}` }));
    const at = (hoursAgo: number, id: string, visitors: number) => {
      const saved = h.now;
      h.setNow(new Date(saved.getTime() - hoursAgo * HOUR));
      for (let v = 0; v < visitors; v++) view(id, h.anonymous, `10.0.0.${v}`);
      h.setNow(saved);
    };
    at(1, ids[0], 5);
    at(2, ids[1], 4);
    at(3, ids[2], 3);
    at(4, ids[3], 2);
    at(5, ids[4], 1);
    at(72, ids[4], 10); // 3 days ago: weekly only
    at(192, ids[3], 50); // 8 days ago: neither
    expect(getRanking(ctx(), { period: "24h" }).map((r) => r.title)).toEqual(["記事0", "記事1", "記事2", "記事3"]);
    expect(getRanking(ctx(), { period: "week" }).map((r) => r.title)).toEqual(["記事4", "記事0", "記事1", "記事2"]);
  });

  it("AC-45.07 category ranking contains only that category", async () => {
    const a = await publish("r-econ", { categoryId: "cat-economy" });
    const b = await publish("r-tech", { categoryId: "cat-technology" });
    view(a);
    view(b);
    expect(getRanking(ctx(), { period: "24h", categoryId: "cat-economy" }).map((r) => r.id)).toEqual([a]);
  });

  it("AC-45.09 unpublished and deleted articles leave the ranking immediately", async () => {
    const a = await publish("r-unpub");
    const b = await publish("r-del");
    view(a);
    view(b);
    unpublishArticle(h.ctx(), h.as(REV), a, "訂正");
    deleteArticle(h.ctx(), h.as("admin1@test.local"), b);
    expect(getRanking(ctx(), { period: "24h" })).toEqual([]);
    expect(getRanking(ctx(), { period: "week" })).toEqual([]);
  });
});

describe("US-44 SEO", () => {
  it("AC-44.01/02/03 NewsArticle with all fields, no body, paywall part", async () => {
    const id = await publish("seo-lock", { title: "SEO記事", sapo: "要約です", body: lockedBody });
    const meta = getPublishedMeta(h.ctx(), slugOf(id))!;
    const json = articleJsonLd(meta, "https://news.example");
    expect(json).toMatchObject({
      "@type": "NewsArticle",
      headline: "SEO記事",
      description: "要約です",
      articleSection: "経済・金融",
      isAccessibleForFree: false,
      hasPart: { cssSelector: PAYWALL_SELECTOR, isAccessibleForFree: false },
      author: [{ name: expect.any(String) }],
    });
    expect(json.image?.[0]).toMatch(/^https:\/\/news\.example\/media\//);
    expect(json.datePublished).toBe(parseJstInput("2026-11-30T12:00")!.toISOString());
    expect(json).not.toHaveProperty("articleBody");
    expect(serializeJsonLd(json)).not.toContain(MARKER);
  });

  it("AC-44.04 in the unlock window: free, no hasPart", async () => {
    const id = await publish("seo-free");
    setUnlockWindow(h.ctx(), h.as(REV), id, { startsAt: h.now, duration: "12h" });
    const json = articleJsonLd(getPublishedMeta(h.ctx(), slugOf(id))!, "https://news.example");
    expect(json.isAccessibleForFree).toBe(true);
    expect(json).not.toHaveProperty("hasPart");
  });

  it("AC-44.05 description from the sapo, OG / Twitter, canonical = the article URL", async () => {
    const id = await publish("seo-meta", { sapo: "サポ文" });
    const meta = articleMetadata(getPublishedMeta(h.ctx(), slugOf(id))!, "https://news.example");
    expect(meta).toMatchObject({
      description: "サポ文",
      alternates: { canonical: `https://news.example/articles/${slugOf(id)}` },
      openGraph: { type: "article" },
      twitter: { card: "summary_large_image" },
    });
  });

  it("AC-44.06/07/09 sitemaps hold published articles only and follow every event", async () => {
    const pub = await publish("sm-pub", { title: "公開記事" });
    await makeArticle(h, "reporter1@test.local", "sm-draft");
    await makeArticle(h, "reporter1@test.local", "sm-sched", "scheduled");
    const slugs = () => listSitemapEntries(h.db).articles.map((a) => a.slug);
    expect(slugs()).toEqual([slugOf(pub)]);
    expect(renderNewsSitemap(listNewsSitemapEntries(h.db, h.now), "https://news.example")).toContain(`/articles/${slugOf(pub)}`);
    unpublishArticle(h.ctx(), h.as(REV), pub, "訂正");
    expect(slugs()).toEqual([]);
    expect(getPublishedMeta(h.ctx(), slugOf(pub))).toBeNull();
    publishArticle(h.ctx(), h.as(REV), pub);
    expect(slugs()).toEqual([slugOf(pub)]);
    deleteArticle(h.ctx(), h.as("admin1@test.local"), pub);
    expect(slugs()).toEqual([]);
  });

  it("news sitemap escapes XML", () => {
    const xml = renderNewsSitemap([{ slug: "a-b-c", title: "A&B <C>", publishedAt: new Date(0) }], "https://x.example");
    expect(xml).toContain("A&amp;B &lt;C&gt;");
  });
});

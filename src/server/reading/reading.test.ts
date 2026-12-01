import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createRevision, deleteArticle, submitRevision, updateRevision } from "@/server/articles/articles";
import { approveRevision, publishArticle, publishRevision, setUnlockWindow, unpublishArticle } from "@/server/articles/publishing";
import { cancelPlan } from "@/server/plans/plans";
import { countVisibleChars } from "@/server/content/preview";
import { articles, subscriptions } from "@/server/db/schema";
import { getArticlePage, listPublished, listSaved, categoryTopics, setSaved } from "@/server/reading/reading";
import { makeArticle } from "@/server/testing/article-fixtures";
import { createHarness, DAY, type Harness } from "@/server/testing/test-context";
import { parseJstInput } from "@/lib/jst";

let h: Harness;
beforeEach(async () => {
  h = await createHarness({ now: parseJstInput("2026-11-30T12:00")! });
});
afterEach(() => h.close());

const MARKER = "LOCKED-SECTION-MARKER";
/** 3,000 visible characters in 10-character sentences; the marker is the last sentence. */
const body3000 = () => `<p>${"本文の段落です。の。".repeat(299)}</p><p>${MARKER.slice(0, 9)}。</p>`;
const visibleOf = (html: string) => countVisibleChars(html.replace(/…/g, ""));

/** Words part → full slug of the articles created in a test (URLs are `{category}-{words}-{id}`). */
const slugs = new Map<string, string>();

/** Creates and publishes an article with a fixed original publish time. */
async function published(slug: string, publishedAt = "2026-11-20T09:00", extra: Parameters<typeof makeArticle>[4] = {}) {
  const id = await makeArticle(h, "reporter1@test.local", slug, "draft", { body: body3000(), ...extra });
  h.db.update(articles).set({ status: "published", slugLocked: true, originalPublishedAt: parseJstInput(publishedAt)!, publishedAt: parseJstInput(publishedAt)! }).where(eq(articles.id, id)).run();
  slugs.set(slug, h.db.select({ slug: articles.slug }).from(articles).where(eq(articles.id, id)).get()!.slug);
  return id;
}
/** Opens an article by the words part used when creating it (or by a full slug). */
const slugFor = (words: string) =>
  slugs.get(words) ?? h.db.select({ slug: articles.slug }).from(articles).where(eq(articles.slugBase, words)).get()?.slug ?? words;
const page = (email: string | null, words: string) => getArticlePage(h.ctx(), email ? h.as(email) : h.anonymous, slugFor(words));

describe("US-40 / US-41 reading rights on the article page", () => {
  it("AC-40.01/02–04 anonymous: metadata in full, body cut to 300 of 3,000, marker absent", async () => {
    await published("a3000");
    const view = (await page(null, "a3000"))!;
    expect(view).toMatchObject({ title: "記事 a3000", sapo: "リード文", cover: { alt: "説明" }, right: { full: false }, cta: "signup" });
    expect(view.preview).toEqual({ totalChars: 3000, previewChars: 300 });
    expect(visibleOf(view.html)).toBe(300);
    expect(view.html).not.toContain(MARKER.slice(0, 9));
  });

  it("AC-41.01/02/07 an active plan reads all 3,000 characters, decided from the DB on each call", async () => {
    await published("a3000");
    const actor = h.as("member_active@test.local");
    const full = (await getArticlePage(h.ctx(), actor, slugFor("a3000")))!;
    expect(full).toMatchObject({ right: { full: true, reason: "premium" }, cta: null, preview: null });
    expect(visibleOf(full.html)).toBe(3000);
    // Same actor object (same "session"), plan changed in the DB → next call follows the DB.
    h.db.update(subscriptions).set({ status: "expired", expiresOn: "2026-11-01" }).where(eq(subscriptions.userId, actor.kind === "user" ? actor.user.id : "")).run();
    expect((await getArticlePage(h.ctx(), actor, slugFor("a3000")))!.right.full).toBe(false);
  });

  it.each(["sysadmin1@test.local", "admin1@test.local", "reviewer1@test.local", "reporter2@test.local"])("AC-41.03 editorial role %s reads in full", async (email) => {
    await published("a3000");
    const view = (await page(email, "a3000"))!;
    expect(view.right).toEqual({ full: true, reason: "editorial" });
    expect(visibleOf(view.html)).toBe(3000);
  });

  it.each(["member_free@test.local", "member_pending@test.local"])("AC-41.04 %s gets the 300-character preview", async (email) => {
    await published("a3000");
    const view = (await page(email, "a3000"))!;
    expect(view).toMatchObject({ right: { full: false, reason: "no_plan" }, cta: "subscribe" });
    expect(visibleOf(view.html)).toBe(300);
  });

  it("AC-40.14 / AC-37.09 an open unlock window gives everyone the full text; a closed one does not", async () => {
    const id = await published("a3000");
    setUnlockWindow(h.ctx(), h.as("reviewer1@test.local"), id, { startsAt: h.now, duration: "12h" });
    for (const email of [null, "member_free@test.local", "member_expired@test.local"]) {
      const view = (await page(email, "a3000"))!;
      expect(view).toMatchObject({ unlocked: true, right: { full: true }, cta: null });
    }
    h.advance(12 * 60 * 60 * 1000);
    expect((await page(null, "a3000"))!.unlocked).toBe(false);
  });

  it("TRANS-19 / AC-34.03 / AC-36.04 only published articles have a page", async () => {
    const id = await published("a-pub");
    await makeArticle(h, "reporter1@test.local", "a-draft");
    await makeArticle(h, "reporter1@test.local", "a-sched", "scheduled");
    expect(await page(null, "a-draft")).toBeNull();
    expect(await page("member_active@test.local", "a-sched")).toBeNull();
    unpublishArticle(h.ctx(), h.as("reviewer1@test.local"), id, "訂正");
    expect(await page("member_active@test.local", "a-pub")).toBeNull();
    publishArticle(h.ctx(), h.as("reviewer1@test.local"), id);
    deleteArticle(h.ctx(), h.as("admin1@test.local"), id);
    expect(await page("sysadmin1@test.local", "a-pub")).toBeNull();
  });

  it("AC-34.07 / AC-50.04 no body is read (no URL signed) for an article that is not published", async () => {
    await makeArticle(h, "reporter1@test.local", "a-draft");
    let signed = 0;
    const store = h.contentStore;
    const spy = { ...store, get: (key: string) => (signed++, store.get(key)) } as typeof store;
    expect(await getArticlePage(h.ctx({ contentStore: spy }), h.anonymous, slugFor("a-draft"))).toBeNull();
    expect(signed).toBe(0);
  });
});

describe("US-47 expired and cancelled plans", () => {
  // member_expired: plan expired 2026-10-31. member_cancelled: cancelled 2026-11-10.
  it("AC-47.01/02/03 before and on the expiry date: full; after: preview with a renewal CTA", async () => {
    await published("p-before", "2026-10-15T09:00");
    await published("p-equal", "2026-10-31T23:59");
    await published("p-after", "2026-11-01T00:00");
    const read = async (slug: string) => (await page("member_expired@test.local", slug))!;
    expect((await read("p-before")).right).toEqual({ full: true, reason: "within_paid_period" });
    expect((await read("p-equal")).right.full).toBe(true);
    const after = await read("p-after");
    expect(after).toMatchObject({ right: { full: false, reason: "after_paid_period" }, cta: "renew" });
    expect(visibleOf(after.html)).toBe(300);
  });

  it("AC-47.04/05 the ORIGINAL publish date counts, not a later revision or republish", async () => {
    h.setNow(parseJstInput("2026-10-20T09:00")!);
    const id = await published("p-repub", "2026-10-20T09:00");
    h.setNow(parseJstInput("2026-11-30T12:00")!);
    createRevision(h.ctx(), h.as("reporter1@test.local"), id);
    await updateRevision(h.ctx(), h.as("reporter1@test.local"), id, { title: "修正版" });
    await submitRevision(h.ctx(), h.as("reporter1@test.local"), id);
    approveRevision(h.ctx(), h.as("reviewer1@test.local"), id);
    publishRevision(h.ctx(), h.as("reviewer1@test.local"), id);
    unpublishArticle(h.ctx(), h.as("reviewer1@test.local"), id, "訂正");
    publishArticle(h.ctx(), h.as("reviewer1@test.local"), id);
    expect((await page("member_expired@test.local", "p-repub"))!.right.full).toBe(true);
  });

  it("AC-47.06 several cycles: the latest expiry date is used", async () => {
    await published("p-between", "2026-11-05T09:00");
    const id = h.userRow("member_expired@test.local").id;
    // Renewed after the first expiry (2026-10-31) and expired again on 2026-11-15.
    h.db.update(subscriptions).set({ startedOn: "2026-10-15", expiresOn: "2026-11-15", status: "expired" }).where(eq(subscriptions.userId, id)).run();
    expect((await page("member_expired@test.local", "p-between"))!.right.full).toBe(true);
  });

  it("AC-47.08 / AC-41.06 a cancelled plan counts as expired on the cancellation date (ASM-03)", async () => {
    await published("p-before-c", "2026-11-10T20:00");
    await published("p-after-c", "2026-11-11T08:00");
    expect((await page("member_cancelled@test.local", "p-before-c"))!.right.full).toBe(true);
    expect((await page("member_cancelled@test.local", "p-after-c"))!.right.full).toBe(false);
    // Cancelling an active plan mid-use: from the next request, cancellation date = today.
    const active = h.as("member_active@test.local");
    await published("p-today", "2026-11-30T08:00");
    await published("p-tomorrow", "2026-11-30T08:00");
    h.db.update(articles).set({ originalPublishedAt: parseJstInput("2026-12-01T08:00")! }).where(eq(articles.slugBase, "p-tomorrow")).run();
    cancelPlan(h.ctx(), h.as("admin1@test.local"), h.userRow("member_active@test.local").id, { reason: "返金" });
    expect((await getArticlePage(h.ctx(), active, slugFor("p-today")))!.right.full).toBe(true);
    expect((await getArticlePage(h.ctx(), active, slugFor("p-tomorrow")))!.right.full).toBe(false);
  });
});

describe("US-42 lists", () => {
  async function seedList() {
    const ids: string[] = [];
    for (let i = 0; i < 12; i++) {
      ids.push(await published(`list-${i}`, `2026-11-${String(10 + i).padStart(2, "0")}T09:00`, { categoryId: i % 2 ? "cat-economy" : "cat-technology", topic: ["半導体", "生成AI", "DX"][i % 3] }));
    }
    for (const status of ["draft", "in_review", "approved", "scheduled", "unpublished"] as const) {
      await makeArticle(h, "reporter1@test.local", `hidden-${status.replace("_", "-")}`, status, { categoryId: "cat-technology" });
    }
    const del = await makeArticle(h, "reporter1@test.local", "hidden-deleted", "draft", { categoryId: "cat-technology" });
    deleteArticle(h.ctx(), h.as("reporter1@test.local"), del);
    return ids;
  }

  it("AC-42.01/02/03 only published, in the right category, newest first", async () => {
    await seedList();
    const home = listPublished(h.ctx(), { pageSize: 50 });
    expect(home.total).toBe(12);
    expect(home.cards.every((c) => /-list-\d+-[a-z0-9]{8}$/.test(c.slug))).toBe(true);
    const dates = home.cards.map((c) => c.publishedAt.getTime());
    expect(dates).toEqual([...dates].sort((a, b) => b - a));
    const tech = listPublished(h.ctx(), { categoryId: "cat-technology", pageSize: 50 });
    expect(tech.cards.every((c) => c.categorySlug === "technology")).toBe(true);
    expect(tech.total).toBe(6);
  });

  it("AC-42.04/05 会員限定 by default; the unlock label while a window is open", async () => {
    const ids = await seedList();
    setUnlockWindow(h.ctx(), h.as("reviewer1@test.local"), ids[0], { startsAt: h.now, duration: "24h" });
    const cards = listPublished(h.ctx(), { pageSize: 50 }).cards;
    expect(cards.find((c) => c.id === ids[0])?.badge).toBe("unlocked");
    expect(cards.filter((c) => c.id !== ids[0]).every((c) => c.badge === "members")).toBe(true);
  });

  it("AC-42.06 sub-topic filter", async () => {
    await seedList();
    expect(categoryTopics(h.ctx(), "cat-technology")).toEqual(["DX", "半導体", "生成AI"]);
    const result = listPublished(h.ctx(), { categoryId: "cat-technology", topic: "半導体", pageSize: 50 });
    expect(result.cards.length).toBeGreaterThan(0);
    expect(result.cards.every((c) => c.topic === "半導体")).toBe(true);
  });

  it("AC-42.07 pages cover everything once", async () => {
    await seedList();
    const pages = [1, 2, 3].map((p) => listPublished(h.ctx(), { page: p, pageSize: 5 }).cards.map((c) => c.id));
    expect(pages.map((p) => p.length)).toEqual([5, 5, 2]);
    expect(new Set(pages.flat()).size).toBe(12);
  });

  it("AC-42.08 lists never read a body file", async () => {
    await seedList();
    let reads = 0;
    const store = h.contentStore;
    const spy = { ...store, get: (key: string) => (reads++, store.get(key)) } as typeof store;
    listPublished(h.ctx({ contentStore: spy }), { pageSize: 50 });
    expect(reads).toBe(0);
  });
});

describe("US-43 saved articles", () => {
  it("AC-43.01 anonymous cannot save (401)", async () => {
    const id = await published("saved-one");
    expect(() => setSaved(h.ctx(), h.anonymous, id, true)).toThrow(expect.objectContaining({ code: "unauthenticated" }));
  });

  it.each(["member_free@test.local", "member_active@test.local", "member_expired@test.local", "member_cancelled@test.local"])(
    "AC-43.02 %s can save (ASM-04)",
    async (email) => {
      const id = await published("saved-one");
      setSaved(h.ctx(), h.as(email), id, true);
      expect(listSaved(h.ctx(), h.as(email)).map((c) => c.id)).toEqual([id]);
      expect((await page(email, "saved-one"))!.saved).toBe(true);
    }
  );

  it("AC-43.03 an unpublished saved article disappears from the list", async () => {
    const id = await published("saved-one");
    setSaved(h.ctx(), h.as("member_active@test.local"), id, true);
    unpublishArticle(h.ctx(), h.as("reviewer1@test.local"), id, "訂正");
    expect(listSaved(h.ctx(), h.as("member_active@test.local"))).toEqual([]);
  });

  it("AC-43.07 tools do not change rights: saving keeps the preview", async () => {
    const id = await published("a3000");
    setSaved(h.ctx(), h.as("member_free@test.local"), id, true);
    expect(visibleOf((await page("member_free@test.local", "a3000"))!.html)).toBe(300);
  });

  it("AC-43.08 a saved list is private to its owner", async () => {
    const id = await published("saved-one");
    setSaved(h.ctx(), h.as("member_active@test.local"), id, true);
    expect(listSaved(h.ctx(), h.as("member_free@test.local"))).toEqual([]);
  });

  it("only published articles can be saved; unsave works", async () => {
    const draft = await makeArticle(h, "reporter1@test.local", "draft-x");
    expect(() => setSaved(h.ctx(), h.as("member_active@test.local"), draft, true)).toThrow(expect.objectContaining({ code: "not_found" }));
    const id = await published("saved-one");
    setSaved(h.ctx(), h.as("member_active@test.local"), id, true);
    setSaved(h.ctx(), h.as("member_active@test.local"), id, false);
    expect(listSaved(h.ctx(), h.as("member_active@test.local"))).toEqual([]);
  });
});

it("expired plans keep their date even after the expiry job ran", async () => {
  await published("p-old", "2026-10-01T09:00");
  h.advance(DAY);
  expect((await page("member_expired@test.local", "p-old"))!.right.full).toBe(true);
});

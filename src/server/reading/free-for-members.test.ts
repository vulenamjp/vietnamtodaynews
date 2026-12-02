import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { getCommentsSection, postComment } from "@/server/comments/comments";
import { articles, users } from "@/server/db/schema";
import { submitPlanRequest } from "@/server/plans/plans";
import { freeForMembers, getArticlePage } from "@/server/reading/reading";
import { canSearchContent } from "@/server/search/search";
import { makeArticle } from "@/server/testing/article-fixtures";
import { createHarness, type Harness } from "@/server/testing/test-context";
import { parseJstInput } from "@/lib/jst";

/** ACCESS_MODE=members: launch phase, every verified member reads in full for free. */
let h: Harness;
beforeEach(async () => {
  h = await createHarness({ now: parseJstInput("2026-11-30T12:00")!, config: { ACCESS_MODE: "members" } });
});
afterEach(() => h.close());

const BODY = `<p>${"本文の段落です。の。".repeat(100)}</p><p>LAST-SENTENCE。</p>`;

async function publishedArticle() {
  const id = await makeArticle(h, "reporter1@test.local", "free-mode", "draft", { body: BODY });
  const at = parseJstInput("2026-11-20T09:00")!;
  h.db.update(articles).set({ status: "published", slugLocked: true, originalPublishedAt: at, publishedAt: at }).where(eq(articles.id, id)).run();
  return { id, slug: h.db.select({ slug: articles.slug }).from(articles).where(eq(articles.id, id)).get()!.slug };
}

const unverify = (email: string) => h.db.update(users).set({ emailVerifiedAt: null }).where(eq(users.email, email)).run();

describe("ACCESS_MODE", () => {
  it("defaults to members; paid is opt-in", async () => {
    expect(freeForMembers(h.config)).toBe(true);
    const paid = await createHarness({ config: { ACCESS_MODE: "paid" } });
    expect(freeForMembers(paid.config)).toBe(false);
    paid.close();
  });
});

describe("reading rights in the free-for-members mode", () => {
  it("a verified member without a plan reads the full text", async () => {
    const { slug } = await publishedArticle();
    const view = (await getArticlePage(h.ctx(), h.as("member_free@test.local"), slug))!;
    expect(view).toMatchObject({ right: { full: true, reason: "member" }, cta: null, preview: null });
    expect(view.html).toContain("LAST-SENTENCE");
  });

  it("an expired plan no longer limits a verified member", async () => {
    const { slug } = await publishedArticle();
    expect((await getArticlePage(h.ctx(), h.as("member_expired@test.local"), slug))!.right).toEqual({ full: true, reason: "member" });
  });

  it("an unverified member gets the preview and is asked to confirm the email", async () => {
    const { slug } = await publishedArticle();
    unverify("member_free@test.local");
    const view = (await getArticlePage(h.ctx(), h.as("member_free@test.local"), slug))!;
    expect(view).toMatchObject({ right: { full: false, reason: "unverified" }, cta: "verify" });
    expect(view.html).not.toContain("LAST-SENTENCE");
  });

  it("anonymous readers get the preview and a free sign-up invitation", async () => {
    const { slug } = await publishedArticle();
    const view = (await getArticlePage(h.ctx(), h.anonymous, slug))!;
    expect(view).toMatchObject({ right: { full: false, reason: "anonymous" }, cta: "register" });
    expect(view.html).not.toContain("LAST-SENTENCE");
  });
});

describe("member features in the free-for-members mode", () => {
  it("verified members may comment; unverified members are told why not", async () => {
    const { id } = await publishedArticle();
    expect(getCommentsSection(h.ctx(), h.as("member_free@test.local"), id)).toMatchObject({ canPost: true, freeForMembers: true });
    postComment(h.ctx(), h.as("member_free@test.local"), id, "参考になりました");
    unverify("member_free@test.local");
    expect(getCommentsSection(h.ctx(), h.as("member_free@test.local"), id)).toMatchObject({ canPost: false, postBlockedReason: "unverified" });
    expect(getCommentsSection(h.ctx(), h.anonymous, id)).toMatchObject({ canPost: false, postBlockedReason: "anonymous", freeForMembers: true });
  });

  it("verified members may search article bodies", () => {
    expect(canSearchContent(h.ctx(), h.as("member_free@test.local"))).toBe(true);
    expect(canSearchContent(h.ctx(), h.anonymous)).toBe(false);
    unverify("member_free@test.local");
    expect(canSearchContent(h.ctx(), h.as("member_free@test.local"))).toBe(false);
  });

  it("plan requests are closed", () => {
    expect(() => submitPlanRequest(h.ctx(), h.as("member_free@test.local"), "monthly")).toThrow(/有料プランの受付/);
  });
});

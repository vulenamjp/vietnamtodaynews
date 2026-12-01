import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { editorArticleStatus, editorCategories, editorCreateDraft, editorListMine, editorSubmit, editorUpdateDraft, parseArticleInput } from "@/server/api/editor-api";
import { issueApiToken, listApiTokens, resolveApiToken, revokeApiToken } from "@/server/api-tokens/api-tokens";
import { setAccountLocked, changeRole } from "@/server/accounts/accounts";
import { uploadImage } from "@/server/articles/media";
import { approveArticle, listReviewQueue } from "@/server/articles/publishing";
import type { Actor } from "@/server/auth/actor";
import { apiTokens, articles, auditLog } from "@/server/db/schema";
import { createHarness, type Harness } from "@/server/testing/test-context";

/** US-74: editor API tokens and the draft / submit API for AI writing tools. */

let h: Harness;
beforeEach(async () => {
  h = await createHarness();
});
afterEach(() => h.close());

const REP1 = "reporter1@test.local";
const REP2 = "reporter2@test.local";
const ADM1 = "admin1@test.local";
const REV1 = "reviewer1@test.local";
const DAY = 24 * 60 * 60 * 1000;

const png = (n: number) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, n, 1, 2, 3]);

/** The actor the API layer builds from a valid token. */
function tokenActor(token: string): Actor {
  const resolved = resolveApiToken(h.db, token, h.now);
  if (!resolved) throw new Error("token did not resolve");
  return { kind: "user", user: resolved.user, sessionId: null };
}
const issue = (email = REP1, by = ADM1) => issueApiToken(h.ctx(), h.as(by), h.userRow(email).id, "Claude Code").token;

async function draftInput(n = 1) {
  const cover = await uploadImage(h.ctx(), h.as(REP1), png(n));
  return {
    title: "ハノイ新線、開業初月の利用者100万人",
    slug: `metro-first-month-${n}`,
    categoryId: "cat-economy",
    topic: "交通",
    sapo: "ハノイの新しい地下鉄路線が開業から1か月で利用者100万人を超えた。",
    coverImageUrl: cover.url,
    coverImageAlt: "開業した駅のホーム",
    body: "<h2>背景</h2><p>市は渋滞緩和を狙う。</p>",
    keywords: ["地下鉄", "ハノイ"],
  };
}

describe("API tokens", () => {
  it("an admin issues a token to a reporter; only a hash is stored; it expires after 90 days", () => {
    const { token, record } = issueApiToken(h.ctx(), h.as(ADM1), h.userRow(REP1).id, "Claude Code");
    expect(token).toMatch(/^vtn_[A-Za-z0-9_-]{43}$/);
    expect(record).toMatchObject({ name: "Claude Code", state: "active", prefix: token.slice(0, 10) });
    expect(record.expiresAt.getTime() - h.now.getTime()).toBe(90 * DAY);
    const row = h.db.select().from(apiTokens).get()!;
    expect(row.tokenHash).not.toContain(token.slice(4));
    expect(h.db.select().from(auditLog).where(eq(auditLog.action, "api_token.issue")).all()).toHaveLength(1);
  });

  it("only reporters can hold a token, and only admins can issue one", () => {
    expect(() => issueApiToken(h.ctx(), h.as(ADM1), h.userRow("member_active@test.local").id, "x")).toThrow(expect.objectContaining({ reason: "not_reporter" }));
    expect(() => issueApiToken(h.ctx(), h.as(ADM1), h.userRow(REV1).id, "x")).toThrow(expect.objectContaining({ reason: "not_reporter" }));
    expect(() => issueApiToken(h.ctx(), h.as(REP1), h.userRow(REP1).id, "x")).toThrow(expect.objectContaining({ code: "forbidden" }));
    expect(() => issueApiToken(h.ctx(), h.as(REV1), h.userRow(REP1).id, "x")).toThrow(expect.objectContaining({ code: "forbidden" }));
    expect(() => issueApiToken(h.ctx(), h.as(ADM1), h.userRow(REP1).id, "  ")).toThrow(expect.objectContaining({ reason: "invalid_name" }));
  });

  it("stops working when revoked, expired, or the account is locked or no longer a reporter", async () => {
    const t1 = issue();
    expect(resolveApiToken(h.db, t1, h.now)?.user.email).toBe(REP1);
    expect(resolveApiToken(h.db, "vtn_wrong", h.now)).toBeNull();
    expect(resolveApiToken(h.db, null, h.now)).toBeNull();

    revokeApiToken(h.ctx(), h.as(ADM1), listApiTokens(h.ctx(), h.as(ADM1), h.userRow(REP1).id)[0].id);
    expect(resolveApiToken(h.db, t1, h.now)).toBeNull();

    const t2 = issue();
    expect(resolveApiToken(h.db, t2, new Date(h.now.getTime() + 90 * DAY))).toBeNull();

    const t3 = issue();
    setAccountLocked(h.ctx(), h.as(ADM1), h.userRow(REP1).id, true);
    expect(resolveApiToken(h.db, t3, h.now)).toBeNull();

    const t4 = issue(REP2);
    await changeRole(h.ctx(), h.as(ADM1), h.userRow(REP2).id, "reviewer");
    expect(resolveApiToken(h.db, t4, h.now)).toBeNull();
  });
});

describe("editor API", () => {
  it("creates a draft owned by the reporter, flagged AI-assisted, and reports what is missing", async () => {
    const actor = tokenActor(issue());
    const created = await editorCreateDraft(h.ctx(), actor, { title: "下書きだけ", slug: "draft-only" });
    expect(created).toMatchObject({ status: "draft", aiAssisted: true, missingForReview: expect.objectContaining({ body: expect.any(String), categoryId: expect.any(String) }) });
    expect(h.db.select().from(articles).where(eq(articles.id, created.id)).get()?.authorId).toBe(h.userRow(REP1).id);

    const updated = await editorUpdateDraft(h.ctx(), actor, created.id, await draftInput());
    expect(updated.missingForReview).toEqual({});
    expect(updated.slug).toMatch(/^economy-metro-first-month-1-[a-z0-9]{8}$/);
    expect(editorListMine(h.ctx(), actor, {}).items.map((i) => i.id)).toEqual([created.id]);
  });

  it("submits for review; the reviewer sees the AI flag; the token can never publish", async () => {
    const actor = tokenActor(issue());
    const { id } = await editorCreateDraft(h.ctx(), actor, await draftInput());
    expect((await editorSubmit(h.ctx(), actor, id)).status).toBe("in_review");
    expect(listReviewQueue(h.ctx(), h.as(REV1)).find((q) => q.articleId === id)?.aiAssisted).toBe(true);
    expect(() => approveArticle(h.ctx(), actor, id)).toThrow(expect.objectContaining({ code: "forbidden" }));
    await expect(editorUpdateDraft(h.ctx(), actor, id, { title: "変更" })).rejects.toMatchObject({ reason: "withdraw_first" });
  });

  it("a token cannot see or touch another reporter's article", async () => {
    const other = tokenActor(issue(REP2));
    const { id } = await editorCreateDraft(h.ctx(), tokenActor(issue(REP1)), { title: "記者1の記事", slug: "reporter-one" });
    await expect(editorArticleStatus(h.ctx(), other, id)).rejects.toMatchObject({ code: "not_found" });
    await expect(editorUpdateDraft(h.ctx(), other, id, { title: "乗っ取り" })).rejects.toMatchObject({ code: "not_found" });
    await expect(editorSubmit(h.ctx(), other, id)).rejects.toMatchObject({ code: "not_found" });
  });

  it("lists categories with their sub-topics", () => {
    const cats = editorCategories(h.ctx(), tokenActor(issue()));
    expect(cats.find((c) => c.id === "cat-economy")).toMatchObject({ slug: "economy", topics: expect.arrayContaining(["交通"]) });
  });

  it("accepts only the documented fields, each with the right type", () => {
    expect(() => parseArticleInput({ title: "x", status: "published" })).toThrow(expect.objectContaining({ reason: "invalid_fields" }));
    expect(() => parseArticleInput({ title: 1 })).toThrow(expect.objectContaining({ reason: "invalid_fields" }));
    expect(() => parseArticleInput(null)).toThrow(expect.objectContaining({ reason: "invalid_body" }));
    expect(parseArticleInput({ title: "x", topic: null, keywords: ["a"] })).toEqual({ title: "x", topic: null, keywords: ["a"] });
  });
});

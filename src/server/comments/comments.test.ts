import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { listAuditLog } from "@/server/audit/audit-log";
import {
  deleteComment,
  deleteOwnComment,
  getCommentsSection,
  hideComment,
  listModerationQueue,
  postComment,
  reportComment,
  restoreComment,
  setCommentsClosed,
} from "@/server/comments/comments";
import { articles, comments } from "@/server/db/schema";
import { makeArticle } from "@/server/testing/article-fixtures";
import { createHarness, MINUTE, type Harness } from "@/server/testing/test-context";

let h: Harness;
let A: string;
beforeEach(async () => {
  h = await createHarness();
  A = await makeArticle(h, "reporter1@test.local", "a3000", "published");
});
afterEach(() => h.close());

const ACTIVE = "member_active@test.local";
const REV = "reviewer1@test.local";
const post = (email: string, body = "勉強になりました。", articleId = A) => postComment(h.ctx(), h.as(email), articleId, body);
const section = (actor = h.anonymous) => getCommentsSection(h.ctx(), actor, A);

describe("US-65 comment on articles", () => {
  it("AC-65.01 a member with a plan in effect and editorial roles post; shown with name and time", () => {
    post(ACTIVE);
    post(REV, "編集部より補足です。");
    const view = section(h.as(ACTIVE));
    expect(view.comments.map((c) => c.body)).toEqual(["勉強になりました。", "編集部より補足です。"]);
    expect(view.comments[0]).toMatchObject({ mine: true, createdAt: h.now });
    expect(view.comments[1].authorName).toBe("レビュアー1");
    expect(view.canPost).toBe(true);
  });

  it("AC-65.02 free, expired and anonymous readers cannot post", () => {
    for (const email of ["member_free@test.local", "member_expired@test.local", "member_cancelled@test.local"]) {
      expect(() => post(email)).toThrow(expect.objectContaining({ code: "forbidden" }));
    }
    expect(() => postComment(h.ctx(), h.anonymous, A, "x")).toThrow(expect.objectContaining({ code: "unauthenticated" }));
    expect(h.db.select().from(comments).all()).toHaveLength(0);
    expect(section(h.as("member_free@test.local"))).toMatchObject({ canPost: false, postBlockedReason: "no_plan" });
    expect(section()).toMatchObject({ canPost: false, postBlockedReason: "anonymous" });
  });

  it("AC-65.03 only readers with full rights get comment texts; others the count", () => {
    post(ACTIVE, "鍵付き部分の引用：…");
    expect(section()).toMatchObject({ visible: false, count: 1, comments: [] });
    expect(section(h.as("member_free@test.local"))).toMatchObject({ visible: false, comments: [] });
    expect(JSON.stringify(section())).not.toContain("鍵付き");
    expect(section(h.as(ACTIVE)).comments).toHaveLength(1);
    expect(section(h.as("reporter2@test.local")).comments).toHaveLength(1);
  });

  it("AC-65.04 stored as plain text (escaped by React on display)", () => {
    const c = post(ACTIVE, "<script>alert(1)</script> https://example.com");
    expect(c.body).toBe("<script>alert(1)</script> https://example.com");
  });

  it("AC-65.05 1–1,000 characters; at most 5 comments per 10 minutes", () => {
    expect(() => post(ACTIVE, "あ".repeat(1001))).toThrow(expect.objectContaining({ fields: { body: expect.any(String) } }));
    expect(() => post(ACTIVE, "   ")).toThrow(expect.objectContaining({ code: "validation" }));
    expect(post(ACTIVE, "あ".repeat(1000)).body).toHaveLength(1000);
    for (let i = 0; i < 4; i++) post(ACTIVE, `コメント${i}`);
    expect(() => post(ACTIVE, "6件目")).toThrow(expect.objectContaining({ code: "rate_limited" }));
    expect(h.db.select().from(comments).all()).toHaveLength(5);
    h.advance(10 * MINUTE);
    expect(post(ACTIVE, "時間をおいて").body).toBe("時間をおいて");
  });

  it("AC-65.06 authors delete their own comment, nobody else's", () => {
    const mine = post(ACTIVE);
    const theirs = post(REV);
    expect(() => deleteOwnComment(h.ctx(), h.as(ACTIVE), theirs.id)).toThrow(expect.objectContaining({ code: "forbidden" }));
    deleteOwnComment(h.ctx(), h.as(ACTIVE), mine.id);
    expect(section(h.as(REV)).comments.map((c) => c.id)).toEqual([theirs.id]);
  });

  it("AC-65.07 one report per reader per comment enters the queue", () => {
    const c = post(ACTIVE);
    expect(reportComment(h.ctx(), h.as("reviewer1@test.local"), c.id, "スパム")).toEqual({ duplicate: false });
    expect(reportComment(h.ctx(), h.as("reviewer1@test.local"), c.id, "スパム")).toEqual({ duplicate: true });
    expect(() => reportComment(h.ctx(), h.as("member_free@test.local"), c.id, "スパム")).toThrow(expect.objectContaining({ code: "not_found" }));
    expect(() => reportComment(h.ctx(), h.as(ACTIVE), c.id, "")).toThrow(expect.objectContaining({ code: "validation" }));
    const [item] = listModerationQueue(h.ctx(), h.as("admin1@test.local"));
    expect(item).toMatchObject({ id: c.id, reportCount: 1, reports: [{ reason: "スパム" }] });
  });

  it("AC-65.08 comments of an unpublished article are not available", () => {
    post(ACTIVE);
    h.db.update(articles).set({ status: "unpublished" }).where(eq(articles.id, A)).run();
    expect(() => section(h.as(ACTIVE))).toThrow(expect.objectContaining({ code: "not_found" }));
    expect(() => post(ACTIVE)).toThrow(expect.objectContaining({ code: "not_found" }));
  });
});

describe("US-66 moderate comments", () => {
  it("AC-66.01 the queue lists reported comments, oldest report first", () => {
    const c1 = post(ACTIVE, "C1");
    const c2 = post(REV, "C2");
    reportComment(h.ctx(), h.as(REV), c1.id, "誹謗中傷");
    h.advance(MINUTE);
    reportComment(h.ctx(), h.as(ACTIVE), c2.id, "スパム");
    reportComment(h.ctx(), h.as("admin1@test.local"), c2.id, "宣伝");
    const queue = listModerationQueue(h.ctx(), h.as(REV));
    expect(queue.map((q) => q.body)).toEqual(["C1", "C2"]);
    expect(queue[1].reports.map((r) => r.reason)).toEqual(["スパム", "宣伝"]);
  });

  it("AC-66.02 hiding needs a reason and can be reversed", () => {
    const c = post(ACTIVE, "C1");
    expect(() => hideComment(h.ctx(), h.as(REV), c.id, " ")).toThrow(expect.objectContaining({ fields: { reason: expect.any(String) } }));
    hideComment(h.ctx(), h.as(REV), c.id, "個人情報を含むため");
    expect(section(h.as(ACTIVE)).comments).toHaveLength(0);
    expect(section(h.as(ACTIVE)).count).toBe(0);
    expect(section(h.as(REV)).comments[0]).toMatchObject({ hidden: true, hiddenReason: "個人情報を含むため" });
    restoreComment(h.ctx(), h.as(REV), c.id);
    expect(section(h.as(ACTIVE)).comments).toHaveLength(1);
  });

  it("AC-66.03 deleting is permanent and needs a reason", () => {
    const c = post(ACTIVE, "C2");
    expect(() => deleteComment(h.ctx(), h.as("admin1@test.local"), c.id, "")).toThrow(expect.objectContaining({ code: "validation" }));
    deleteComment(h.ctx(), h.as("admin1@test.local"), c.id, "違法な内容");
    expect(h.db.select().from(comments).where(eq(comments.id, c.id)).get()).toBeUndefined();
    expect(section(h.as(REV)).comments).toHaveLength(0);
  });

  it("AC-66.04 closing stops new comments and keeps existing ones", () => {
    post(ACTIVE, "既存");
    setCommentsClosed(h.ctx(), h.as(REV), A, true, "荒れているため");
    expect(() => post(ACTIVE)).toThrow(expect.objectContaining({ code: "conflict", reason: "comments_closed" }));
    expect(section(h.as(ACTIVE))).toMatchObject({ closed: true, canPost: false, postBlockedReason: "closed" });
    expect(section(h.as(ACTIVE)).comments).toHaveLength(1);
    setCommentsClosed(h.ctx(), h.as(REV), A, false);
    expect(post(ACTIVE, "再開").body).toBe("再開");
  });

  it("AC-66.05 reporters (even the article owner) and members cannot moderate", () => {
    const c = post(ACTIVE);
    for (const email of ["reporter1@test.local", ACTIVE]) {
      const forbidden = expect.objectContaining({ code: "forbidden" });
      expect(() => listModerationQueue(h.ctx(), h.as(email))).toThrow(forbidden);
      expect(() => hideComment(h.ctx(), h.as(email), c.id, "x")).toThrow(forbidden);
      expect(() => restoreComment(h.ctx(), h.as(email), c.id)).toThrow(forbidden);
      expect(() => deleteComment(h.ctx(), h.as(email), c.id, "x")).toThrow(forbidden);
      expect(() => setCommentsClosed(h.ctx(), h.as(email), A, true, "x")).toThrow(forbidden);
    }
    expect(section(h.as(REV)).comments[0].hidden).toBe(false);
  });

  it("AC-66.06 every moderation action is audited with its reason", () => {
    const c1 = post(ACTIVE, "C1");
    const c2 = post(ACTIVE, "C2");
    hideComment(h.ctx(), h.as(REV), c1.id, "理由1");
    restoreComment(h.ctx(), h.as(REV), c1.id, "誤りのため");
    deleteComment(h.ctx(), h.as(REV), c2.id, "理由3");
    setCommentsClosed(h.ctx(), h.as(REV), A, true, "理由4");
    setCommentsClosed(h.ctx(), h.as(REV), A, false, "理由5");
    const actions = ["comment.hide", "comment.restore", "comment.delete", "comment.close", "comment.reopen"];
    const notes = actions.map((action) => listAuditLog(h.db, { action }).rows[0]?.note);
    expect(notes).toEqual(["理由1", "誤りのため", "理由3", "理由4", "理由5"]);
  });
});

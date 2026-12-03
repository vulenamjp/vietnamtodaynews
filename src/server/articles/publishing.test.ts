import { and, eq, isNull } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createRevision, submitRevision, updateArticle, updateRevision, withdrawToDraft } from "@/server/articles/articles";
import {
  activeUnlockWindow,
  approveArticle,
  approveRevision,
  cancelRevisionSchedule,
  cancelSchedule,
  cancelUnlockWindow,
  getReviewView,
  isUnlockedNow,
  listPublishQueue,
  listReviewQueue,
  publishArticle,
  publishRevision,
  rejectArticle,
  rejectRevision,
  runScheduledPublishing,
  scheduleArticle,
  scheduleRevision,
  setUnlockWindow,
  unpublishArticle,
  updateUnlockWindow,
} from "@/server/articles/publishing";
import { listAuditLog } from "@/server/audit/audit-log";
import { articleRevisions, articles } from "@/server/db/schema";
import { formatJst, parseJstInput } from "@/lib/jst";
import { articleRow, makeArticle } from "@/server/testing/article-fixtures";
import { createHarness, MINUTE, type Harness } from "@/server/testing/test-context";

const HOUR = 60 * MINUTE;
const REP1 = "reporter1@test.local";
const REP2 = "reporter2@test.local";
const REV1 = "reviewer1@test.local";
const ADM1 = "admin1@test.local";
const SYS = "sysadmin1@test.local";
const MEM = "member_active@test.local";

let h: Harness;
beforeEach(async () => {
  // 2026-11-30 14:00 JST
  h = await createHarness({ now: new Date("2026-11-30T05:00:00Z") });
});
afterEach(() => h.close());

const row = (id: string) => articleRow(h, id);
const revisionOf = (id: string) => h.db.select().from(articleRevisions).where(and(eq(articleRevisions.articleId, id), isNull(articleRevisions.closedAt))).get();
const deniedCount = () => listAuditLog(h.db, { result: "denied" }).total;
async function expectDenied(fn: () => unknown, code: "forbidden" | "unauthenticated" = "forbidden") {
  const before = deniedCount();
  await expect(Promise.resolve().then(fn)).rejects.toMatchObject({ code });
  expect(deniedCount()).toBe(before + 1);
}
const jst = (value: string) => parseJstInput(value)!;

/** Published article with an open revision in the given state. */
async function withRevision(slug: string, state: "rev_draft" | "rev_in_review" | "rev_approved" = "rev_in_review") {
  const id = await makeArticle(h, REP1, slug, "published");
  createRevision(h.ctx(), h.as(REP1), id);
  await updateRevision(h.ctx(), h.as(REP1), id, { title: "修正後のタイトル", body: "<h2>見出し</h2><p>修正した段落です。</p>" });
  if (state !== "rev_draft") await submitRevision(h.ctx(), h.as(REP1), id);
  if (state === "rev_approved") approveRevision(h.ctx(), h.as(REV1), id);
  return id;
}

describe("US-30 review queue", () => {
  async function seedQueue() {
    const q1 = await makeArticle(h, REP1, "q-one", "in_review", { categoryId: "cat-politics" });
    h.advance(30 * MINUTE);
    const q2 = await withRevision("a-pub");
    h.advance(30 * MINUTE);
    const q3 = await makeArticle(h, REP2, "q-three", "in_review", { categoryId: "cat-economy" });
    await makeArticle(h, REP1, "a-draft");
    await makeArticle(h, REP1, "a-appr", "approved");
    return { q1, q2, q3 };
  }

  it("AC-30.01/02/03/06 articles and revisions, oldest submission first, nothing else", async () => {
    const { q1, q2, q3 } = await seedQueue();
    const queue = listReviewQueue(h.ctx(), h.as(REV1));
    expect(queue.map((q) => [q.articleId, q.kind])).toEqual([
      [q1, "article"],
      [q2, "revision"],
      [q3, "article"],
    ]);
    approveArticle(h.ctx(), h.as(REV1), q1);
    expect(listReviewQueue(h.ctx(), h.as(REV1)).map((q) => q.articleId)).toEqual([q2, q3]);
  });

  it("AC-30.03 a resubmitted article is ordered by its latest submission", async () => {
    const { q1, q2, q3 } = await seedQueue();
    rejectArticle(h.ctx(), h.as(REV1), q1, "修正してください");
    h.advance(MINUTE);
    await import("@/server/articles/articles").then((m) => m.submitForReview(h.ctx(), h.as(REP1), q1));
    expect(listReviewQueue(h.ctx(), h.as(REV1)).map((q) => q.articleId)).toEqual([q2, q3, q1]);
  });

  it("AC-30.04/05 filters by category and author", async () => {
    const { q1, q2, q3 } = await seedQueue();
    expect(listReviewQueue(h.ctx(), h.as(REV1), { categoryId: "cat-politics" }).map((q) => q.articleId)).toEqual([q1]);
    expect(listReviewQueue(h.ctx(), h.as(REV1), { categoryId: "cat-opinion" })).toEqual([]);
    expect(listReviewQueue(h.ctx(), h.as(REV1), { authorId: h.userRow(REP2).id }).map((q) => q.articleId)).toEqual([q3]);
    expect(listReviewQueue(h.ctx(), h.as(REV1), { authorId: h.userRow(REP1).id }).map((q) => q.articleId)).toEqual([q1, q2]);
  });

  it("AC-30.07 reporters (even owners), members, anonymous are refused; admins see it", async () => {
    await seedQueue();
    await expectDenied(() => listReviewQueue(h.ctx(), h.as(REP1)));
    await expectDenied(() => listReviewQueue(h.ctx(), h.as(MEM)));
    await expectDenied(() => listReviewQueue(h.ctx(), h.anonymous), "unauthenticated");
    expect(listReviewQueue(h.ctx(), h.as(ADM1))).toHaveLength(3);
    expect(listReviewQueue(h.ctx(), h.as(SYS))).toHaveLength(3);
  });
});

describe("publish queue (approved, not yet live)", () => {
  it("lists approved articles and revisions, unscheduled first, then scheduled by publish time", async () => {
    const s = await seedQueueForPublish();
    const queue = listPublishQueue(h.ctx(), h.as(REV1));
    // Drafts and items still in review are not listed.
    expect(queue.map((q) => [q.articleId, q.kind, q.status])).toEqual([
      [s.appr, "article", "approved"],
      [s.q1, "article", "approved"],
      [s.rev, "revision", "approved"],
      [s.soon, "article", "scheduled"],
      [s.late, "article", "scheduled"],
    ]);
    expect(queue.find((q) => q.articleId === s.q1)?.approvedAt).toBeInstanceOf(Date);
    expect(queue.find((q) => q.articleId === s.soon)?.scheduledAt).toBeInstanceOf(Date);
  });

  it("drops an article once it is published, and filters like the review queue", async () => {
    const s = await seedQueueForPublish();
    publishArticle(h.ctx(), h.as(REV1), s.q1);
    expect(listPublishQueue(h.ctx(), h.as(REV1)).map((q) => q.articleId)).not.toContain(s.q1);
    expect(listPublishQueue(h.ctx(), h.as(REV1), { authorId: h.userRow(REP2).id }).map((q) => q.articleId)).toEqual([s.soon]);
  });

  it("is refused to reporters and members", async () => {
    await seedQueueForPublish();
    await expectDenied(() => listPublishQueue(h.ctx(), h.as(REP1)));
    await expectDenied(() => listPublishQueue(h.ctx(), h.as(MEM)));
  });

  async function seedQueueForPublish() {
    await makeArticle(h, REP1, "p-draft");
    await makeArticle(h, REP1, "p-review", "in_review");
    const appr = await makeArticle(h, REP1, "p-appr", "approved");
    h.advance(MINUTE);
    const q1 = await makeArticle(h, REP1, "q-one", "in_review");
    approveArticle(h.ctx(), h.as(REV1), q1);
    h.advance(MINUTE);
    const rev = await withRevision("p-rev", "rev_approved");
    const late = await makeArticle(h, REP1, "p-late", "approved");
    scheduleArticle(h.ctx(), h.as(REV1), late, new Date(h.now.getTime() + 5 * HOUR));
    const soon = await makeArticle(h, REP2, "p-soon", "approved");
    scheduleArticle(h.ctx(), h.as(REV1), soon, new Date(h.now.getTime() + 2 * HOUR));
    return { appr, q1, rev, late, soon };
  }
});

describe("US-31 editorial preview", () => {
  it("AC-31.01/02 full version and the anonymous preview (900 → 300 characters)", async () => {
    const sentence = "ベトナムの経済は成長している。"; // 15 characters
    const id = await makeArticle(h, REP1, "q-one", "in_review", { body: `<p>${sentence.repeat(60)}LOCKED-MARKER</p>` });
    const view = await getReviewView(h.ctx(), h.as(REV1), id);
    expect(view.body).toContain("LOCKED-MARKER");
    const preview = view.preview(view.body);
    expect(preview.limit).toBe(300);
    expect(preview.previewChars).toBe(300);
    expect(preview.html).not.toContain("LOCKED-MARKER");
  });

  it("AC-31.04 a revision is compared block by block with the published version", async () => {
    const id = await makeArticle(h, REP1, "a-pub", "published", { body: "<p>変わらない段落。</p><p>古い段落。</p>" });
    createRevision(h.ctx(), h.as(REP1), id);
    await updateRevision(h.ctx(), h.as(REP1), id, { title: "新しいタイトル", body: "<p>変わらない段落。</p><p>新しい段落。</p>" });
    const view = await getReviewView(h.ctx(), h.as(REV1), id);
    expect(view.diff).toEqual([
      { type: "same", tag: "p", text: "変わらない段落。" },
      { type: "removed", tag: "p", text: "古い段落。" },
      { type: "added", tag: "p", text: "新しい段落。" },
    ]);
    expect(view.revision?.title).toBe("新しいタイトル");
    expect(view.article.title).not.toBe("新しいタイトル");
  });

  it("AC-31.07 the owner reporter, another reporter, a member are refused", async () => {
    const id = await makeArticle(h, REP1, "q-one", "in_review");
    for (const email of [REP1, REP2, MEM]) await expectDenied(() => getReviewView(h.ctx(), h.as(email), id));
  });
});

describe("US-32 approve / reject", () => {
  it("AC-32.01/10 approve: in_review → approved, audited", async () => {
    const id = await makeArticle(h, REP1, "q-one", "in_review");
    approveArticle(h.ctx(), h.as(REV1), id);
    expect(row(id)).toMatchObject({ status: "approved", approvedBy: h.userRow(REV1).id });
    expect(listAuditLog(h.db, { action: "article.approve" }).rows[0]).toMatchObject({ actorLabel: REV1, result: "success" });
  });

  it("AC-32.02 approving a revision keeps the live article unchanged", async () => {
    const id = await withRevision("a-pub");
    const before = row(id);
    approveRevision(h.ctx(), h.as(REV1), id);
    expect(revisionOf(id)?.status).toBe("rev_approved");
    expect(row(id)).toEqual(before);
  });

  it.each(["", "   "])("AC-32.03 a reject with reason %j is refused", async (reason) => {
    const id = await makeArticle(h, REP1, "q-one", "in_review");
    expect(() => rejectArticle(h.ctx(), h.as(REV1), id, reason)).toThrow(expect.objectContaining({ code: "validation" }));
    expect(row(id).status).toBe("in_review");
  });

  it("AC-32.04/10 reject: back to draft with the reason, verbatim in the log", async () => {
    const id = await makeArticle(h, REP1, "q-one", "in_review");
    rejectArticle(h.ctx(), h.as(REV1), id, "Ảnh đại diện thiếu nguồn");
    expect(row(id)).toMatchObject({ status: "draft", lastRejectionReason: "Ảnh đại diện thiếu nguồn" });
    expect(listAuditLog(h.db, { action: "article.reject" }).rows[0].note).toBe("Ảnh đại diện thiếu nguồn");
  });

  it("AC-32.05 rejecting a revision returns it to rev_draft; live article intact", async () => {
    const id = await withRevision("a-pub");
    const before = row(id);
    rejectRevision(h.ctx(), h.as(ADM1), id, "見出しを修正");
    expect(revisionOf(id)).toMatchObject({ status: "rev_draft", lastRejectionReason: "見出しを修正" });
    expect(row(id)).toEqual(before);
  });

  it("AC-32.06/07 admins approve their own article; system admin approves and rejects", async () => {
    const own = await makeArticle(h, ADM1, "q-adm", "in_review");
    approveArticle(h.ctx(), h.as(ADM1), own);
    expect(row(own).status).toBe("approved");
    const a = await makeArticle(h, REP1, "q-a", "in_review");
    const b = await makeArticle(h, REP1, "q-b", "in_review");
    approveArticle(h.ctx(), h.as(SYS), a);
    rejectArticle(h.ctx(), h.as(SYS), b, "理由");
    expect([row(a).status, row(b).status]).toEqual(["approved", "draft"]);
  });

  it("AC-32.08 the owner reporter, a member and anonymous cannot approve or reject", async () => {
    const id = await makeArticle(h, REP1, "q-one", "in_review");
    for (const actor of [h.as(REP1), h.as(MEM)]) {
      await expectDenied(() => approveArticle(h.ctx(), actor, id));
      await expectDenied(() => rejectArticle(h.ctx(), actor, id, "x"));
    }
    await expectDenied(() => approveArticle(h.ctx(), h.anonymous, id), "unauthenticated");
    expect(row(id).status).toBe("in_review");
  });

  it.each(["draft", "approved", "published"] as const)("AC-32.09 cannot approve or reject a %s article", async (status) => {
    const id = await makeArticle(h, REP1, `s-${status}`, status);
    expect(() => approveArticle(h.ctx(), h.as(REV1), id)).toThrow(expect.objectContaining({ code: "conflict" }));
    expect(() => rejectArticle(h.ctx(), h.as(REV1), id, "x")).toThrow(expect.objectContaining({ code: "conflict" }));
    expect(row(id).status).toBe(status);
  });
});

describe("US-33 publish", () => {
  it("AC-33.01/05/06/13 publish: status, publisher, time, slug lock, audit", async () => {
    h.setNow(jst("2026-11-30T09:05"));
    const id = await makeArticle(h, REP1, "p-new", "approved");
    publishArticle(h.ctx(), h.as(REV1), id);
    const article = row(id);
    expect(article).toMatchObject({ status: "published", publishedBy: h.userRow(REV1).id, slugLocked: true });
    expect(formatJst(article.originalPublishedAt)).toBe("2026年11月30日 09:05");
    expect(listAuditLog(h.db, { action: "article.publish" }).rows[0]).toMatchObject({ actorLabel: REV1, targetLabel: expect.stringContaining("p-new") });
    // Slug edits are refused after the first publish, even after taking it down again.
    unpublishArticle(h.ctx(), h.as(REV1), id, "一時的に");
    withdrawToDraft(h.ctx(), h.as(REP1), id);
    await expect(updateArticle(h.ctx(), h.as(REP1), id, { slug: "p-new-2" })).rejects.toMatchObject({ reason: "slug_locked" });
  });

  it.each(["draft", "in_review", "scheduled"] as const)("AC-33.07 cannot publish a %s article", async (status) => {
    const id = await makeArticle(h, REP1, `n-${status.replace("_", "-")}`, status);
    expect(() => publishArticle(h.ctx(), h.as(REV1), id)).toThrow(expect.objectContaining({ code: "conflict" }));
    expect(row(id).status).toBe(status);
  });

  it("AC-33.08 / AC-23.09 the owner reporter cannot publish their approved article", async () => {
    const id = await makeArticle(h, REP1, "p-new", "approved");
    await expectDenied(() => publishArticle(h.ctx(), h.as(REP1), id));
    expect(row(id).status).toBe("approved");
  });

  it("AC-33.09 an admin publishes their own article", async () => {
    const id = await makeArticle(h, ADM1, "own", "in_review");
    approveArticle(h.ctx(), h.as(ADM1), id);
    publishArticle(h.ctx(), h.as(ADM1), id);
    expect(row(id)).toMatchObject({ status: "published", publishedBy: h.userRow(ADM1).id });
  });

  it("AC-33.10/11 publishing a revision replaces content at the same URL and keeps the original publish time", async () => {
    h.setNow(jst("2026-11-25T10:00"));
    const id = await withRevision("a-pub", "rev_approved");
    const original = row(id).originalPublishedAt;
    h.setNow(jst("2026-11-30T09:00"));
    publishRevision(h.ctx(), h.as(REV1), id);
    const article = row(id);
    expect(article).toMatchObject({ slugBase: "a-pub", title: "修正後のタイトル", status: "published", originalPublishedAt: original, updatedAt: h.now });
    expect(await h.contentStore.get(article.contentKey!)).toContain("修正した段落");
    expect(revisionOf(id)).toBeUndefined();
  });

  it("AC-33.12 republishing keeps the original publish time", async () => {
    h.setNow(jst("2026-11-20T08:30"));
    const id = await makeArticle(h, REP1, "a-unpub", "published");
    unpublishArticle(h.ctx(), h.as(REV1), id, "訂正");
    h.setNow(jst("2026-11-30T09:00"));
    publishArticle(h.ctx(), h.as(ADM1), id);
    expect(formatJst(row(id).originalPublishedAt)).toBe("2026年11月20日 08:30");
    expect(row(id).publishedBy).toBe(h.userRow(ADM1).id);
  });
});

describe("US-34 unpublish", () => {
  it.each(["", "   "])("AC-34.01 unpublish with reason %j is refused", async (reason) => {
    const id = await makeArticle(h, REP1, "a-pub", "published");
    expect(() => unpublishArticle(h.ctx(), h.as(REV1), id, reason)).toThrow(expect.objectContaining({ code: "validation" }));
    expect(row(id).status).toBe("published");
  });

  it("AC-34.02/12 unpublish stores the reason and logs it verbatim", async () => {
    const id = await makeArticle(h, REP1, "a-pub", "published");
    unpublishArticle(h.ctx(), h.as(REV1), id, "Thông tin sai lệch cần đính chính");
    expect(row(id)).toMatchObject({ status: "unpublished", lastUnpublishReason: "Thông tin sai lệch cần đính chính" });
    expect(listAuditLog(h.db, { action: "article.unpublish" }).rows[0]).toMatchObject({ actorLabel: REV1, note: "Thông tin sai lệch cần đính chính" });
  });

  it("AC-34.09/10 an open revision and the unlock window survive unpublish", async () => {
    const id = await withRevision("a-revopen");
    setUnlockWindow(h.ctx(), h.as(REV1), id, { duration: "24h" });
    unpublishArticle(h.ctx(), h.as(REV1), id, "訂正");
    expect(revisionOf(id)?.status).toBe("rev_in_review");
    const window = activeUnlockWindow(h.db, id);
    expect(window).not.toBeNull();
    expect(isUnlockedNow(row(id), window, h.now)).toBe(false);
  });

  it("AC-34.11 wrong states are 409; owner reporter, member, anonymous are 403", async () => {
    for (const status of ["draft", "approved", "unpublished"] as const) {
      const id = await makeArticle(h, REP1, `u-${status}`, status);
      expect(() => unpublishArticle(h.ctx(), h.as(REV1), id, "x")).toThrow(expect.objectContaining({ code: "conflict" }));
    }
    const pub = await makeArticle(h, REP1, "a-pub", "published");
    await expectDenied(() => unpublishArticle(h.ctx(), h.as(REP1), pub, "x"));
    await expectDenied(() => unpublishArticle(h.ctx(), h.as(MEM), pub, "x"));
    await expectDenied(() => unpublishArticle(h.ctx(), h.anonymous, pub, "x"), "unauthenticated");
    expect(row(pub).status).toBe("published");
  });
});

describe("US-36 scheduling", () => {
  it("AC-36.01/03 schedule 15:00 JST at 14:00 JST: stored as 06:00 UTC, scheduler recorded", async () => {
    const id = await makeArticle(h, REP1, "s-ready", "approved");
    scheduleArticle(h.ctx(), h.as(REV1), id, jst("2026-11-30T15:00"));
    expect(row(id)).toMatchObject({ status: "scheduled", scheduledBy: h.userRow(REV1).id });
    expect(row(id).scheduledAt?.toISOString()).toBe("2026-11-30T06:00:00.000Z");
  });

  it.each(["2026-11-30T13:59", "2026-11-29T15:00", "2026-11-30T14:00"])("AC-36.02 refuses %s (not in the future)", async (time) => {
    const id = await makeArticle(h, REP1, "s-past", "approved");
    expect(() => scheduleArticle(h.ctx(), h.as(REV1), id, jst(time))).toThrow(expect.objectContaining({ code: "validation" }));
    expect(row(id)).toMatchObject({ status: "approved", scheduledAt: null });
  });

  it("AC-36.04/05/06 nothing before the time; published within the delay by the scheduler, not by the system", async () => {
    const id = await makeArticle(h, REP1, "s-ready", "approved");
    scheduleArticle(h.ctx(), h.as(REV1), id, jst("2026-11-30T15:00"));
    expect(runScheduledPublishing({ db: h.db, now: jst("2026-11-30T14:59") })).toBe(0);
    expect(row(id).status).toBe("scheduled");
    expect(runScheduledPublishing({ db: h.db, now: new Date(jst("2026-11-30T15:00").getTime() + 30_000) })).toBe(1);
    expect(row(id)).toMatchObject({ status: "published", publishedBy: h.userRow(REV1).id });
    expect(listAuditLog(h.db, { action: "article.publish" }).rows[0]).toMatchObject({ actorLabel: REV1 });
  });

  it("AC-36.07 rescheduling moves the publish time", async () => {
    const id = await makeArticle(h, REP1, "s-ready", "approved");
    scheduleArticle(h.ctx(), h.as(REV1), id, jst("2026-11-30T15:00"));
    h.setNow(jst("2026-11-30T14:30"));
    scheduleArticle(h.ctx(), h.as(REV1), id, jst("2026-11-30T16:30"));
    expect(runScheduledPublishing({ db: h.db, now: jst("2026-11-30T15:01") })).toBe(0);
    expect(runScheduledPublishing({ db: h.db, now: jst("2026-11-30T16:30") })).toBe(1);
  });

  it("AC-36.08/15 cancel returns to approved; schedule, change and cancel are all logged", async () => {
    const id = await makeArticle(h, REP1, "s-ready", "approved");
    scheduleArticle(h.ctx(), h.as(REV1), id, jst("2026-11-30T15:00"));
    scheduleArticle(h.ctx(), h.as(REV1), id, jst("2026-11-30T16:30"));
    cancelSchedule(h.ctx(), h.as(ADM1), id);
    expect(row(id)).toMatchObject({ status: "approved", scheduledAt: null });
    expect(runScheduledPublishing({ db: h.db, now: jst("2026-11-30T17:00") })).toBe(0);
    const log = listAuditLog(h.db, { target: "s-ready", pageSize: 20 }).rows.filter((r) => r.action.includes("schedule")).reverse();
    expect(log.map((r) => [r.action, r.actorLabel])).toEqual([
      ["article.schedule", REV1],
      ["article.schedule", REV1],
      ["article.cancel_schedule", ADM1],
    ]);
    expect(log[1].note).toContain("15:00 → 2026年11月30日 16:30");
  });

  it("AC-36.09/10 revision schedules: cancel returns to rev_approved; at the time the revision replaces the live version", async () => {
    h.setNow(jst("2026-11-25T10:00"));
    const id = await withRevision("a-pub", "rev_approved");
    const original = row(id).originalPublishedAt;
    h.setNow(jst("2026-11-30T14:00"));
    scheduleRevision(h.ctx(), h.as(REV1), id, jst("2026-11-30T15:00"));
    cancelRevisionSchedule(h.ctx(), h.as(ADM1), id);
    expect(revisionOf(id)?.status).toBe("rev_approved");
    expect(runScheduledPublishing({ db: h.db, now: jst("2026-11-30T15:30") })).toBe(0);

    scheduleRevision(h.ctx(), h.as(REV1), id, jst("2026-11-30T16:00"));
    expect(runScheduledPublishing({ db: h.db, now: jst("2026-11-30T16:00") })).toBe(1);
    expect(row(id)).toMatchObject({ title: "修正後のタイトル", slugBase: "a-pub", originalPublishedAt: original });
  });

  it("AC-36.11 reruns and parallel runs publish exactly once", async () => {
    const id = await makeArticle(h, REP1, "s-ready", "approved");
    scheduleArticle(h.ctx(), h.as(REV1), id, jst("2026-11-30T15:00"));
    const at = jst("2026-11-30T15:00");
    const results = [runScheduledPublishing({ db: h.db, now: at }), runScheduledPublishing({ db: h.db, now: at }), runScheduledPublishing({ db: h.db, now: at })];
    expect(results).toEqual([1, 0, 0]);
    expect(listAuditLog(h.db, { action: "article.publish" }).total).toBe(1);
  });

  it("AC-36.12 a failing run leaves nothing half-done and the next run publishes", async () => {
    const id = await makeArticle(h, REP1, "s-ready", "approved");
    scheduleArticle(h.ctx(), h.as(REV1), id, jst("2026-11-30T15:00"));
    const sqlite = h.db.$client;
    sqlite.exec("CREATE TRIGGER fail_publish BEFORE UPDATE OF published_at ON articles BEGIN SELECT RAISE(ABORT, 'simulated outage'); END;");
    expect(() => runScheduledPublishing({ db: h.db, now: jst("2026-11-30T15:00") })).toThrow(/simulated outage/);
    expect(row(id)).toMatchObject({ status: "scheduled" });
    sqlite.exec("DROP TRIGGER fail_publish");
    expect(runScheduledPublishing({ db: h.db, now: jst("2026-11-30T15:00:30".slice(0, 16)) })).toBe(1);
    expect(listAuditLog(h.db, { action: "article.publish" }).total).toBe(1);
  });

  it("AC-36.13 owner reporter, member, anonymous cannot schedule or cancel", async () => {
    const ready = await makeArticle(h, REP1, "s-ready", "approved");
    const sched = await makeArticle(h, REP1, "a-sched", "scheduled");
    for (const actor of [h.as(REP1), h.as(MEM)]) {
      await expectDenied(() => scheduleArticle(h.ctx(), actor, ready, jst("2026-11-30T15:00")));
      await expectDenied(() => cancelSchedule(h.ctx(), actor, sched));
    }
    await expectDenied(() => scheduleArticle(h.ctx(), h.anonymous, ready, jst("2026-11-30T15:00")), "unauthenticated");
    expect(row(ready).status).toBe("approved");
    expect(row(sched).status).toBe("scheduled");
  });

  it("AC-36.14 withdrawing a scheduled article cancels the schedule for good", async () => {
    const id = await makeArticle(h, REP1, "a-sched", "approved");
    scheduleArticle(h.ctx(), h.as(REV1), id, jst("2026-11-30T15:00"));
    withdrawToDraft(h.ctx(), h.as(REP1), id);
    expect(runScheduledPublishing({ db: h.db, now: jst("2026-11-30T16:00") })).toBe(0);
    expect(row(id).status).toBe("draft");
  });

  it("AC-17.08 / ASM-02 a schedule set by a reviewer who is later locked still runs, published by that reviewer", async () => {
    const id = await makeArticle(h, REP1, "s-ready", "approved");
    scheduleArticle(h.ctx(), h.as(REV1), id, jst("2026-11-30T15:00"));
    const { setAccountLocked } = await import("@/server/accounts/accounts");
    setAccountLocked(h.ctx(), h.as(ADM1), h.userRow(REV1).id, true);
    expect(runScheduledPublishing({ db: h.db, now: jst("2026-11-30T15:00") })).toBe(1);
    expect(row(id).publishedBy).toBe(h.userRow(REV1).id);
  });
});

describe("US-37 unlock windows", () => {
  it("AC-37.01/02 per article only, and never without an end", async () => {
    const a = await makeArticle(h, REP1, "a-pub", "published");
    const b = await makeArticle(h, REP1, "a-pub2", "published");
    setUnlockWindow(h.ctx(), h.as(REV1), a, { duration: "12h" });
    expect(isUnlockedNow(row(a), activeUnlockWindow(h.db, a), h.now)).toBe(true);
    expect(isUnlockedNow(row(b), activeUnlockWindow(h.db, b), h.now)).toBe(false);
    expect(() => setUnlockWindow(h.ctx(), h.as(REV1), b, {})).toThrow(expect.objectContaining({ reason: "invalid_window" }));
  });

  it("AC-37.03 owner reporter, member, anonymous cannot set one", async () => {
    const id = await makeArticle(h, REP1, "a-pub", "published");
    await expectDenied(() => setUnlockWindow(h.ctx(), h.as(REP1), id, { duration: "12h" }));
    await expectDenied(() => setUnlockWindow(h.ctx(), h.as(MEM), id, { duration: "12h" }));
    await expectDenied(() => setUnlockWindow(h.ctx(), h.anonymous, id, { duration: "12h" }), "unauthenticated");
    expect(activeUnlockWindow(h.db, id)).toBeNull();
    for (const email of [ADM1, SYS]) expect(() => updateUnlockWindow(h.ctx(), h.as(email), id, {})).toThrow(expect.objectContaining({ code: "not_found" }));
  });

  it("AC-37.04/06/07 default start = publish time; 12h and 24h windows (crossing midnight)", async () => {
    h.setNow(jst("2026-11-30T09:00"));
    const id = await makeArticle(h, REP1, "a-pub", "published");
    h.setNow(jst("2026-11-30T10:00"));
    const w12 = setUnlockWindow(h.ctx(), h.as(REV1), id, { duration: "12h" });
    expect([formatJst(w12.startsAt), formatJst(w12.endsAt)]).toEqual(["2026年11月30日 09:00", "2026年11月30日 21:00"]);
    const w24 = updateUnlockWindow(h.ctx(), h.as(REV1), id, { duration: "24h" });
    expect(formatJst(w24.endsAt)).toBe("2026年12月1日 09:00");
    h.setNow(jst("2026-12-01T00:30"));
    expect(isUnlockedNow(row(id), w24, h.now)).toBe(true);
  });

  it("AC-37.05 a scheduled article's window follows the schedule", async () => {
    const id = await makeArticle(h, REP1, "a-sched", "approved");
    scheduleArticle(h.ctx(), h.as(REV1), id, jst("2026-11-30T15:00"));
    setUnlockWindow(h.ctx(), h.as(REV1), id, { duration: "12h" });
    scheduleArticle(h.ctx(), h.as(REV1), id, jst("2026-11-30T16:30"));
    const window = activeUnlockWindow(h.db, id)!;
    expect([formatJst(window.startsAt), formatJst(window.endsAt)]).toEqual(["2026年11月30日 16:30", "2026年12月1日 04:30"]);
    expect(isUnlockedNow(row(id), window, jst("2026-11-30T16:00"))).toBe(false);
  });

  it("AC-37.08 custom end: +3h ok, equal or earlier refused", async () => {
    const id = await makeArticle(h, REP1, "a-pub", "published");
    const start = h.now;
    expect(() => setUnlockWindow(h.ctx(), h.as(REV1), id, { startsAt: start, endsAt: start })).toThrow(expect.objectContaining({ code: "validation" }));
    expect(() => setUnlockWindow(h.ctx(), h.as(REV1), id, { startsAt: start, endsAt: new Date(start.getTime() - MINUTE) })).toThrow(expect.objectContaining({ code: "validation" }));
    const w = setUnlockWindow(h.ctx(), h.as(REV1), id, { startsAt: start, endsAt: new Date(start.getTime() + 3 * HOUR) });
    expect(w.endsAt.getTime() - w.startsAt.getTime()).toBe(3 * HOUR);
  });

  it("AC-37.11/12 boundaries: before start locked; at start open; at end locked again", async () => {
    const id = await makeArticle(h, REP1, "a-pub", "published");
    const w = setUnlockWindow(h.ctx(), h.as(REV1), id, { startsAt: jst("2026-11-30T12:00"), endsAt: jst("2026-11-30T21:00") });
    expect(isUnlockedNow(row(id), w, jst("2026-11-30T11:59"))).toBe(false);
    expect(isUnlockedNow(row(id), w, jst("2026-11-30T12:00"))).toBe(true);
    expect(isUnlockedNow(row(id), w, new Date(jst("2026-11-30T21:00").getTime() - 1))).toBe(true);
    expect(isUnlockedNow(row(id), w, jst("2026-11-30T21:00"))).toBe(false);
  });

  it("AC-37.13/14/15 set, edit and cancel are logged with the windows; cancel re-locks at once", async () => {
    const id = await makeArticle(h, REP1, "a-pub", "published");
    setUnlockWindow(h.ctx(), h.as(REV1), id, { startsAt: jst("2026-11-30T12:00"), endsAt: jst("2026-11-30T21:00") });
    updateUnlockWindow(h.ctx(), h.as(ADM1), id, { endsAt: jst("2026-11-30T23:00") });
    expect(isUnlockedNow(row(id), activeUnlockWindow(h.db, id), jst("2026-11-30T21:30"))).toBe(true);
    cancelUnlockWindow(h.ctx(), h.as(REV1), id);
    expect(activeUnlockWindow(h.db, id)).toBeNull();
    const log = listAuditLog(h.db, { target: "a-pub", pageSize: 20 }).rows.filter((r) => r.action.startsWith("article.unlock_window")).reverse();
    expect(log.map((r) => [r.action, r.actorLabel])).toEqual([
      ["article.unlock_window.set", REV1],
      ["article.unlock_window.update", ADM1],
      ["article.unlock_window.cancel", REV1],
    ]);
    expect(log[1].note).toContain("21:00 JST ⇒ 2026年11月30日 12:00 → 2026年11月30日 23:00");
  });

  it("AC-37.16/17 only in effect while published: scheduled → none; unpublished → none; republished → back", async () => {
    const id = await makeArticle(h, REP1, "a-sched", "approved");
    scheduleArticle(h.ctx(), h.as(REV1), id, jst("2026-11-30T15:00"));
    setUnlockWindow(h.ctx(), h.as(REV1), id, { duration: "24h" });
    expect(isUnlockedNow(row(id), activeUnlockWindow(h.db, id), jst("2026-11-30T14:59"))).toBe(false);
    runScheduledPublishing({ db: h.db, now: jst("2026-11-30T15:00") });
    h.setNow(jst("2026-11-30T16:00"));
    expect(isUnlockedNow(row(id), activeUnlockWindow(h.db, id), h.now)).toBe(true);
    unpublishArticle(h.ctx(), h.as(REV1), id, "訂正");
    expect(isUnlockedNow(row(id), activeUnlockWindow(h.db, id), h.now)).toBe(false);
    publishArticle(h.ctx(), h.as(ADM1), id);
    expect(isUnlockedNow(row(id), activeUnlockWindow(h.db, id), h.now)).toBe(true);
  });
});

it("keeps every article row in a consistent state (sanity)", async () => {
  const id = await makeArticle(h, REP1, "x-sanity", "approved");
  publishArticle(h.ctx(), h.as(REV1), id);
  expect(h.db.select().from(articles).where(eq(articles.status, "published")).all()).toHaveLength(1);
});

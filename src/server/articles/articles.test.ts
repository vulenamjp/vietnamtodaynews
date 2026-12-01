import { readdirSync } from "node:fs";
import path from "node:path";

import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  cancelRevision,
  createArticle,
  createRevision,
  deleteArticle,
  getArticleForEditor,
  listAllArticles,
  listMyArticles,
  listTrash,
  restoreArticle,
  submitForReview,
  submitRevision,
  suggestSlug,
  updateArticle,
  updateRevision,
  withdrawToDraft,
  type ArticleInput,
} from "@/server/articles/articles";
import { uploadImage } from "@/server/articles/media";
import { purgeDeletedArticles } from "@/server/articles/purge";
import { listAuditLog } from "@/server/audit/audit-log";
import { articleRevisions, articles, contentVersions, type Article } from "@/server/db/schema";
import { createHarness, DAY, type Harness } from "@/server/testing/test-context";

let h: Harness;
beforeEach(async () => {
  h = await createHarness();
});
afterEach(() => h.close());

const REP1 = "reporter1@test.local";
const REP2 = "reporter2@test.local";
const ADM1 = "admin1@test.local";
const SYS = "sysadmin1@test.local";
const REV1 = "reviewer1@test.local";
const MEM = "member_active@test.local";

let imageCounter = 0;
const png = () => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ++imageCounter, 1, 2, 3]);

async function fullInput(slug: string, extra: Partial<ArticleInput> = {}): Promise<ArticleInput> {
  const cover = await uploadImage(h.ctx(), h.as(REP1), png());
  return {
    title: "Thủ đô mở tuyến metro mới",
    slug,
    categoryId: "cat-economy",
    topic: "交通",
    sapo: "ハノイで新しい地下鉄路線が開業した。",
    coverImageUrl: cover.url,
    coverImageAlt: "開業式の様子",
    coverImageCaption: "ハノイ市内",
    keywords: "地下鉄, ハノイ",
    readingTimeMinutes: 4,
    body: "<h2>見出し</h2><p>本文の段落です。</p>",
    ...extra,
  };
}

async function make(owner: string, slug: string, status: Article["status"] = "draft", extra: Partial<ArticleInput> = {}) {
  const { id } = await createArticle(h.ctx(), h.as(owner), await fullInput(slug, extra));
  if (status !== "draft") {
    h.db
      .update(articles)
      .set({
        status,
        slugLocked: status === "published" || status === "unpublished",
        originalPublishedAt: status === "published" || status === "unpublished" ? h.now : null,
        scheduledAt: status === "scheduled" ? new Date(h.now.getTime() + DAY) : null,
      })
      .where(eq(articles.id, id))
      .run();
  }
  return id;
}

const row = (id: string) => h.db.select().from(articles).where(eq(articles.id, id)).get()!;
const deniedCount = () => listAuditLog(h.db, { result: "denied" }).total;

async function expectDenied(fn: () => unknown, code: "forbidden" | "unauthenticated" = "forbidden") {
  const before = deniedCount();
  await expect(Promise.resolve().then(fn)).rejects.toMatchObject({ code });
  expect(deniedCount()).toBe(before + 1);
}

describe("US-20 create article", () => {
  it.each([[REV1], [MEM]])("AC-20.01 %s cannot create (403 + audit, nothing stored)", async (email) => {
    await expectDenied(async () => createArticle(h.ctx(), h.as(email), await fullInput("forbidden-one")));
    expect(h.db.select().from(articles).where(eq(articles.slugBase, "forbidden-one")).all()).toHaveLength(0);
  });

  it("AC-20.01 anonymous gets 401 + audit", async () => {
    await expectDenied(async () => createArticle(h.ctx(), h.anonymous, await fullInput("anon-one")), "unauthenticated");
  });

  it("AC-20.02/03/04 a new article is a draft owned by its creator with all metadata", async () => {
    const id = await make(ADM1, "thu-do-mo-tuyen-metro-moi");
    expect(row(id)).toMatchObject({
      status: "draft",
      authorId: h.userRow(ADM1).id,
      title: "Thủ đô mở tuyến metro mới",
      slugBase: "thu-do-mo-tuyen-metro-moi",
      slug: `economy-thu-do-mo-tuyen-metro-moi-${row(id).publicId}`,
      categoryId: "cat-economy",
      topic: "交通",
      sapo: "ハノイで新しい地下鉄路線が開業した。",
      coverImageAlt: "開業式の様子",
      coverImageCaption: "ハノイ市内",
      keywords: ["地下鉄", "ハノイ"],
      readingTimeMinutes: 4,
    });
    expect(row(id).coverImageUrl).toMatch(/^\/media\/images\//);
    expect(listMyArticles(h.ctx(), h.as(REP1)).rows.map((r) => r.id)).not.toContain(id);
    expect(listMyArticles(h.ctx(), h.as(ADM1)).rows.map((r) => r.id)).toContain(id);
  });

  it("AC-20.06 the body is a file in the private store; the DB keeps only the key", async () => {
    const id = await make(REP1, "body-in-file", "draft", { body: "<p>BODY-MARKER 本文</p>" });
    const article = row(id);
    expect(JSON.stringify(article)).not.toContain("BODY-MARKER");
    expect(await h.contentStore.get(article.contentKey!)).toContain("BODY-MARKER");
    expect((await h.contentStore.readSigned(`http://localhost:3000/dev-cdn/${article.contentKey}`)).status).toBe(403);
  });

  it("AC-20.07 images are public: served by key without any signature", async () => {
    const { key, url } = await uploadImage(h.ctx(), h.as(REP1), png());
    expect(url).toBe(`/media/${key}`);
    expect(await h.mediaStore.read(key)).not.toBeNull();
  });

  it("rejects files that are not images, whatever their name", async () => {
    await expect(uploadImage(h.ctx(), h.as(REP1), new TextEncoder().encode("<script>alert(1)</script>"))).rejects.toMatchObject({
      reason: "unsupported_type",
    });
  });

  it("slug format: {category}-{words}-{8-character public id}", async () => {
    const id = await make(REP1, "land-law-housing");
    const article = row(id);
    expect(article.publicId).toMatch(/^[a-z0-9]{8}$/);
    expect(article.slug).toBe(`economy-land-law-housing-${article.publicId}`);
  });

  it("AC-20.08/09 (revised 2026-11-30) the same words never clash: the public id keeps every URL unique", async () => {
    const a = await make(REP1, "a-pub", "published");
    const b = await make(REP2, "a-pub");
    expect(row(a).slug).not.toBe(row(b).slug);
    expect(new Set([row(a).publicId, row(b).publicId]).size).toBe(2);
  });

  it("AC-20.10 before the first publish the URL follows the words and the category", async () => {
    const id = await make(REP1, "a-draft");
    const publicId = row(id).publicId;
    await updateArticle(h.ctx(), h.as(REP1), id, { slug: "a-draft-moi", categoryId: "cat-technology" });
    expect(row(id)).toMatchObject({ slug: `technology-a-draft-moi-${publicId}`, slugBase: "a-draft-moi", publicId, status: "draft" });
    await updateArticle(h.ctx(), h.as(REP1), id, { categoryId: null });
    expect(row(id).slug).toBe(`a-draft-moi-${publicId}`);
  });

  it("AC-20.11 a draft is visible to owner, reviewer, admin, system admin; 404 for others", async () => {
    const id = await make(REP1, "a-draft");
    for (const email of [REP1, REV1, ADM1, SYS]) await expect(getArticleForEditor(h.ctx(), h.as(email), id)).resolves.toBeDefined();
    await expect(getArticleForEditor(h.ctx(), h.as(REP2), id)).rejects.toMatchObject({ code: "not_found" });
    await expect(getArticleForEditor(h.ctx(), h.as(MEM), id)).rejects.toMatchObject({ code: "not_found" });
    expect(listMyArticles(h.ctx(), h.as(REP2)).rows).toHaveLength(0);
  });

  it("AC-20.12 a draft with only a title can be saved", async () => {
    const { id, slug } = await createArticle(h.ctx(), h.as(REP1), { title: "Bản nháp chỉ có tiêu đề" });
    expect(slug).toBe(`ban-nhap-chi-co-tieu-de-${row(id).publicId}`);
    expect(row(id)).toMatchObject({ status: "draft", categoryId: null, contentKey: null, coverImageUrl: null });
  });

  it("a Japanese-only title needs a manual slug", async () => {
    await expect(createArticle(h.ctx(), h.as(REP1), { title: "半導体戦略" })).rejects.toMatchObject({ fields: { slug: expect.any(String) } });
    expect(suggestSlug("Thủ đô mở tuyến metro mới")).toBe("thu-do-mo-tuyen-metro-moi");
  });
});

describe("US-21 edit article", () => {
  it("AC-21.01 a reporter editing another reporter's article: 403 + audit, unchanged", async () => {
    const id = await make(REP2, "a-draft2");
    await expectDenied(() => updateArticle(h.ctx(), h.as(REP1), id, { title: "乗っ取り" }));
    await expectDenied(() => updateArticle(h.ctx(), h.as(REP1), id, { body: "<p>乗っ取り</p>" }));
    expect(row(id).title).toBe("Thủ đô mở tuyến metro mới");
  });

  it("AC-21.02 reviewer and member cannot edit; anonymous gets 401", async () => {
    const id = await make(REP1, "a-draft");
    await expectDenied(() => updateArticle(h.ctx(), h.as(REV1), id, { title: "x" }));
    await expectDenied(() => updateArticle(h.ctx(), h.as(MEM), id, { title: "x" }));
    await expectDenied(() => updateArticle(h.ctx(), h.anonymous, id, { title: "x" }), "unauthenticated");
  });

  it("AC-21.03/14 admin and system admin edit any article; last editor recorded, owner unchanged", async () => {
    const id = await make(REP2, "a-draft2");
    await updateArticle(h.ctx(), h.as(ADM1), id, { sapo: "管理者が更新" });
    expect(row(id)).toMatchObject({ sapo: "管理者が更新", lastEditorId: h.userRow(ADM1).id, updatedAt: h.now, authorId: h.userRow(REP2).id });
    h.advance(60_000);
    await updateArticle(h.ctx(), h.as(SYS), id, { keywords: "新キーワード" });
    expect(row(id)).toMatchObject({ keywords: ["新キーワード"], lastEditorId: h.userRow(SYS).id, updatedAt: h.now });
  });

  it("AC-21.04 a draft is edited in place", async () => {
    const id = await make(REP1, "a-draft");
    await updateArticle(h.ctx(), h.as(REP1), id, { title: "新しいタイトル", body: "<p>段落1</p><p>段落2</p>" });
    const view = await getArticleForEditor(h.ctx(), h.as(REP1), id);
    expect(view.article).toMatchObject({ title: "新しいタイトル", status: "draft" });
    expect(view.body).toContain("段落2");
  });

  it.each(["in_review", "approved", "scheduled", "unpublished"] as const)("AC-21.05 a %s article cannot be edited directly (409)", async (status) => {
    const id = await make(REP1, `a-${status.replace("_", "-")}`, status);
    await expect(updateArticle(h.ctx(), h.as(REP1), id, { title: "直接編集" })).rejects.toMatchObject({ code: "conflict", reason: "withdraw_first" });
    expect(row(id).status).toBe(status);
  });

  it("AC-21.06/07/08 withdraw to draft, then edit; a schedule is cancelled", async () => {
    for (const status of ["in_review", "approved", "scheduled"] as const) {
      const id = await make(REP1, `w-${status.replace("_", "-")}`, status);
      withdrawToDraft(h.ctx(), h.as(REP1), id);
      expect(row(id)).toMatchObject({ status: "draft", scheduledAt: null });
      await updateArticle(h.ctx(), h.as(REP1), id, { title: "戻して編集" });
      expect(row(id).title).toBe("戻して編集");
    }
    expect(listAuditLog(h.db, { action: "article.cancel_schedule" }).total).toBe(1);
  });

  it("AC-21.09 only owner, admin, system admin may withdraw", async () => {
    const id = await make(REP1, "a-rev", "in_review");
    await expectDenied(() => withdrawToDraft(h.ctx(), h.as(REP2), id));
    await expectDenied(() => withdrawToDraft(h.ctx(), h.as(REV1), id));
    expect(row(id).status).toBe("in_review");
    withdrawToDraft(h.ctx(), h.as(ADM1), id);
    expect(row(id).status).toBe("draft");
  });

  it("AC-21.10 editing a published article goes through a revision; the live version is untouched", async () => {
    const id = await make(REP1, "a-pub", "published");
    const before = row(id);
    await expect(updateArticle(h.ctx(), h.as(REP1), id, { title: "x" })).rejects.toMatchObject({ reason: "use_revision" });

    createRevision(h.ctx(), h.as(REP1), id);
    await updateRevision(h.ctx(), h.as(REP1), id, { title: "修正後のタイトル", body: "<p>修正後の本文</p>" });

    const view = await getArticleForEditor(h.ctx(), h.as(REP1), id);
    expect(view.revision).toMatchObject({ status: "rev_draft", title: "修正後のタイトル" });
    expect(view.revisionBody).toContain("修正後の本文");
    expect(row(id)).toEqual(before);
    expect(await h.contentStore.get(before.contentKey!)).not.toContain("修正後");
  });

  it("AC-21.11 at most one open revision, also while it is in review", async () => {
    const id = await make(REP1, "a-revopen", "published");
    createRevision(h.ctx(), h.as(REP1), id);
    expect(() => createRevision(h.ctx(), h.as(ADM1), id)).toThrow(expect.objectContaining({ reason: "revision_open" }));
    await submitRevision(h.ctx(), h.as(REP1), id);
    expect(() => createRevision(h.ctx(), h.as(REP1), id)).toThrow(expect.objectContaining({ reason: "revision_open" }));
    const open = h.db.select().from(articleRevisions).where(eq(articleRevisions.articleId, id)).all().filter((r) => !r.closedAt);
    expect(open).toHaveLength(1);
  });

  it("AC-21.12 the owner cancels a revision in rev_draft, not after submission", async () => {
    const id = await make(REP1, "a-pub", "published");
    createRevision(h.ctx(), h.as(REP1), id);
    cancelRevision(h.ctx(), h.as(REP1), id);
    expect((await getArticleForEditor(h.ctx(), h.as(REP1), id)).revision).toBeNull();

    createRevision(h.ctx(), h.as(REP1), id);
    await submitRevision(h.ctx(), h.as(REP1), id);
    expect(() => cancelRevision(h.ctx(), h.as(REP1), id)).toThrow(expect.objectContaining({ reason: "revision_not_draft" }));
  });

  it("AC-21.13 each content save adds a version; old files keep their content", async () => {
    const id = await make(REP1, "a-draft", "draft", { body: "<p>版1</p>" });
    const v1 = row(id).contentKey!;
    await updateArticle(h.ctx(), h.as(REP1), id, { body: "<p>版1</p><p>段落A</p>" });
    await updateArticle(h.ctx(), h.as(REP1), id, { body: "<p>版1</p><p>段落A</p><p>段落B</p>" });

    const versions = h.db.select().from(contentVersions).where(eq(contentVersions.articleId, id)).all();
    expect(versions).toHaveLength(3);
    expect(new Set(versions.map((v) => v.key)).size).toBe(3);
    expect(await h.contentStore.get(v1)).toBe("<p>版1</p>");
    // Saving the same body again does not create a version.
    await updateArticle(h.ctx(), h.as(REP1), id, { body: "<p>版1</p><p>段落A</p><p>段落B</p>", title: "タイトルのみ変更" });
    expect(h.db.select().from(contentVersions).where(eq(contentVersions.articleId, id)).all()).toHaveLength(3);
  });

  it("AC-21.15 the slug is locked after the first publish, also through a revision", async () => {
    const id = await make(REP1, "a-pub", "unpublished");
    withdrawToDraft(h.ctx(), h.as(REP1), id);
    const lockedSlug = row(id).slug;
    await expect(updateArticle(h.ctx(), h.as(ADM1), id, { slug: "a-pub-moi" })).rejects.toMatchObject({ reason: "slug_locked" });
    // Other edits (even a new category) keep the frozen URL.
    await updateArticle(h.ctx(), h.as(ADM1), id, { categoryId: "cat-politics" });
    expect(row(id).slug).toBe(lockedSlug);

    const pub = await make(REP1, "b-pub", "published");
    createRevision(h.ctx(), h.as(REP1), pub);
    await expect(updateRevision(h.ctx(), h.as(REP1), pub, { slug: "b-pub-moi" })).rejects.toMatchObject({ reason: "slug_locked" });
    expect(row(id).slug).toBe(lockedSlug);
  });
});

describe("US-22 delete article", () => {
  it("AC-22.01/02/12 the owner deletes a draft or an unpublished article; audited", async () => {
    const draft = await make(REP1, "a-draft");
    const unpub = await make(REP1, "a-unpub", "unpublished");
    deleteArticle(h.ctx(), h.as(REP1), draft);
    deleteArticle(h.ctx(), h.as(REP1), unpub);
    expect(row(draft).status).toBe("deleted");
    expect(row(unpub).status).toBe("deleted");
    expect(listMyArticles(h.ctx(), h.as(REP1)).rows).toHaveLength(0);
    expect(listAuditLog(h.db, { action: "article.delete", target: "a-draft" }).rows[0]).toMatchObject({ actorLabel: REP1, result: "success" });
  });

  it("AC-22.03 deleting another reporter's article: 403 + audit", async () => {
    const draft = await make(REP2, "a-draft2");
    const unpub = await make(REP2, "a-unpub2", "unpublished");
    await expectDenied(() => deleteArticle(h.ctx(), h.as(REP1), draft));
    await expectDenied(() => deleteArticle(h.ctx(), h.as(REP1), unpub));
    expect(row(draft).status).toBe("draft");
  });

  it.each(["approved", "scheduled", "in_review"] as const)("AC-22.04/05/11 %s must be withdrawn first (409)", async (status) => {
    const id = await make(REP1, `d-${status.replace("_", "-")}`, status);
    expect(() => deleteArticle(h.ctx(), h.as(REP1), id)).toThrow(expect.objectContaining({ code: "conflict" }));
    expect(row(id).status).toBe(status);
    withdrawToDraft(h.ctx(), h.as(REP1), id);
    deleteArticle(h.ctx(), h.as(REP1), id);
    expect(row(id).status).toBe("deleted");
  });

  it("AC-22.06/07 a reporter can never delete a published article; the UI gets the reason", async () => {
    const id = await make(REP1, "a-pub", "published");
    await expectDenied(() => deleteArticle(h.ctx(), h.as(REP1), id));
    expect(row(id).status).toBe("published");
    const view = await getArticleForEditor(h.ctx(), h.as(REP1), id);
    expect(view.actions).toMatchObject({ delete: false, deleteBlockedReason: expect.stringContaining("公開中") });
    const draftView = await getArticleForEditor(h.ctx(), h.as(REP1), await make(REP1, "a-draft"));
    expect(draftView.actions.delete).toBe(true);
  });

  it("AC-22.08 an admin deletes a published article: unpublish then delete, both audited", async () => {
    const id = await make(REP2, "a-pub2", "published");
    deleteArticle(h.ctx(), h.as(ADM1), id);
    expect(row(id).status).toBe("deleted");
    const actions = listAuditLog(h.db, { target: "a-pub2", pageSize: 10 }).rows.map((r) => r.action).reverse();
    expect(actions.slice(-2)).toEqual(["article.unpublish", "article.delete"]);
  });

  it("AC-22.09 reviewer and member cannot delete", async () => {
    const id = await make(REP1, "a-draft");
    await expectDenied(() => deleteArticle(h.ctx(), h.as(REV1), id));
    await expectDenied(() => deleteArticle(h.ctx(), h.as(MEM), id));
    expect(row(id).status).toBe("draft");
  });
});

describe("US-23 submit for review", () => {
  it("AC-23.01/12 a complete draft moves to in_review and is audited", async () => {
    const id = await make(REP1, "b-full");
    await submitForReview(h.ctx(), h.as(REP1), id);
    expect(row(id).status).toBe("in_review");
    expect(listAuditLog(h.db, { action: "article.submit_review" }).rows[0]).toMatchObject({ actorLabel: REP1, targetLabel: expect.stringContaining("b-full") });
  });

  it.each([
    ["AC-23.02", { title: "   " }, "title"],
    ["AC-23.03", { categoryId: null }, "categoryId"],
    ["AC-23.04", { body: "<p>   </p><p>&nbsp;</p>" }, "body"],
    ["AC-23.05", { coverImageUrl: null }, "coverImageUrl"],
    ["AC-23.06", { coverImageAlt: "" }, "coverImageAlt"],
  ] as const)("%s a missing required field blocks submission", async (_id, patch, field) => {
    const id = await make(REP1, "b-missing");
    if ("title" in patch) {
      // A blank title cannot even be saved; simulate an old record without one.
      h.db.update(articles).set({ title: "" }).where(eq(articles.id, id)).run();
    } else {
      await updateArticle(h.ctx(), h.as(REP1), id, patch);
    }
    await expect(submitForReview(h.ctx(), h.as(REP1), id)).rejects.toMatchObject({ code: "validation", fields: { [field]: expect.any(String) } });
    expect(row(id).status).toBe("draft");
  });

  it("AC-23.06 adding the missing alt makes submission succeed", async () => {
    const id = await make(REP1, "b-no-alt", "draft", { coverImageAlt: "" });
    await expect(submitForReview(h.ctx(), h.as(REP1), id)).rejects.toMatchObject({ code: "validation" });
    await updateArticle(h.ctx(), h.as(REP1), id, { coverImageAlt: "説明" });
    await submitForReview(h.ctx(), h.as(REP1), id);
    expect(row(id).status).toBe("in_review");
  });

  it("AC-23.07 submitting another reporter's article: 403 + audit", async () => {
    const id = await make(REP2, "a-draft2");
    await expectDenied(() => submitForReview(h.ctx(), h.as(REP1), id));
    expect(row(id).status).toBe("draft");
  });

  it.each(["in_review", "approved", "scheduled", "published", "unpublished"] as const)("AC-23.08 cannot submit from %s", async (status) => {
    const id = await make(REP1, `s-${status.replace("_", "-")}`, status);
    await expect(submitForReview(h.ctx(), h.as(REP1), id)).rejects.toMatchObject({ code: "conflict" });
    expect(row(id).status).toBe(status);
  });

  it("AC-23.10 reviewer and member cannot submit", async () => {
    const id = await make(REP1, "b-full");
    await expectDenied(() => submitForReview(h.ctx(), h.as(REV1), id));
    await expectDenied(() => submitForReview(h.ctx(), h.as(MEM), id));
  });

  it("AC-23.11 admin and system admin submit their own articles", async () => {
    for (const email of [ADM1, SYS]) {
      const id = await make(email, `own-${email.split("@")[0]}`);
      await submitForReview(h.ctx(), h.as(email), id);
      expect(row(id).status).toBe("in_review");
    }
  });

  it("AC-23.13 a revision is checked the same way before rev_in_review", async () => {
    const id = await make(REP1, "a-pub", "published");
    createRevision(h.ctx(), h.as(REP1), id);
    await updateRevision(h.ctx(), h.as(REP1), id, { coverImageAlt: "" });
    await expect(submitRevision(h.ctx(), h.as(REP1), id)).rejects.toMatchObject({ fields: { coverImageAlt: expect.any(String) } });
    await updateRevision(h.ctx(), h.as(REP1), id, { coverImageAlt: "説明" });
    await submitRevision(h.ctx(), h.as(REP1), id);
    expect(h.db.select().from(articleRevisions).where(and(eq(articleRevisions.articleId, id))).get()?.status).toBe("rev_in_review");
  });
});

describe("US-24 my articles", () => {
  it("AC-24.01/02 only my articles, filterable by every status", async () => {
    const statuses = ["draft", "in_review", "approved", "scheduled", "published", "unpublished"] as const;
    for (const status of statuses) await make(REP1, `my-${status.replace("_", "-")}`, status);
    await make(REP2, "a-draft2");

    const all = listMyArticles(h.ctx(), h.as(REP1));
    expect(all.total).toBe(6);
    for (const status of statuses) {
      const rows = listMyArticles(h.ctx(), h.as(REP1), { status }).rows;
      expect(rows.map((r) => r.status)).toEqual([status]);
    }
  });

  it("AC-24.03 the rejection reason is shown verbatim", async () => {
    const id = await make(REP1, "rejected-one");
    h.db.update(articles).set({ lastRejectionReason: "Thiếu nguồn dẫn chứng" }).where(eq(articles.id, id)).run();
    expect(listMyArticles(h.ctx(), h.as(REP1)).rows[0]).toMatchObject({ status: "draft", lastRejectionReason: "Thiếu nguồn dẫn chứng" });
  });

  it("AC-24.04 an open revision is listed with its own status", async () => {
    const id = await make(REP1, "a-revopen", "published");
    createRevision(h.ctx(), h.as(REP1), id);
    expect(listMyArticles(h.ctx(), h.as(REP1)).rows[0]).toMatchObject({ status: "published", revisionStatus: "rev_draft" });
    await submitRevision(h.ctx(), h.as(REP1), id);
    expect(listMyArticles(h.ctx(), h.as(REP1)).rows[0].revisionStatus).toBe("rev_in_review");
  });

  it("AC-24.07 an owner parameter cannot widen the list", async () => {
    await make(REP2, "a-draft2");
    const query = { owner: h.userRow(REP2).id } as Parameters<typeof listMyArticles>[2];
    expect(listMyArticles(h.ctx(), h.as(REP1), query).rows).toHaveLength(0);
  });

  it("reviewers and admins see every article; members cannot list", async () => {
    await make(REP1, "x-one");
    await make(REP2, "x-two");
    expect(listAllArticles(h.ctx(), h.as(REV1)).total).toBe(2);
    await expectDenied(() => listAllArticles(h.ctx(), h.as(REP1)));
    await expectDenied(() => listMyArticles(h.ctx(), h.as(MEM)));
  });
});

describe("US-25 trash", () => {
  it("AC-25.01/06 a deleted article is hidden everywhere except the trash; 404 for its former owner", async () => {
    const id = await make(REP1, "a-del");
    deleteArticle(h.ctx(), h.as(REP1), id);
    await expect(getArticleForEditor(h.ctx(), h.as(REP1), id)).rejects.toMatchObject({ code: "not_found" });
    expect(listAllArticles(h.ctx(), h.as(ADM1)).total).toBe(0);
    expect(listTrash(h.ctx(), h.as(ADM1)).map((t) => t.id)).toEqual([id]);
  });

  it("AC-25.02 only admin and system admin see the trash", async () => {
    for (const email of [REP1, REV1, MEM]) await expectDenied(() => listTrash(h.ctx(), h.as(email)));
    await expectDenied(() => listTrash(h.ctx(), h.anonymous), "unauthenticated");
    expect(listTrash(h.ctx(), h.as(SYS))).toEqual([]);
  });

  it("AC-25.03 the purge date is deletion + 30 days", async () => {
    h.setNow(new Date("2026-11-01T03:00:00Z"));
    const id = await make(REP1, "a-del");
    deleteArticle(h.ctx(), h.as(REP1), id);
    expect(listTrash(h.ctx(), h.as(ADM1))[0].purgeAfter).toEqual(new Date("2026-12-01T03:00:00Z"));
  });

  it("AC-25.04/09 restore returns a once-published article to draft, slug kept, audited", async () => {
    const id = await make(REP2, "a-del", "published");
    deleteArticle(h.ctx(), h.as(ADM1), id);
    restoreArticle(h.ctx(), h.as(ADM1), id);
    expect(row(id)).toMatchObject({ status: "draft", slugBase: "a-del", slugLocked: true, deletedAt: null });
    expect(listMyArticles(h.ctx(), h.as(REP2)).rows.map((r) => r.id)).toContain(id);
    expect(listAuditLog(h.db, { action: "article.restore" }).rows[0]).toMatchObject({ actorLabel: ADM1 });
  });

  it("AC-25.05 reporter (even the owner) and reviewer cannot restore", async () => {
    const id = await make(REP1, "a-del");
    deleteArticle(h.ctx(), h.as(REP1), id);
    await expectDenied(() => restoreArticle(h.ctx(), h.as(REP1), id));
    await expectDenied(() => restoreArticle(h.ctx(), h.as(REV1), id));
    expect(row(id).status).toBe("deleted");
  });

  it("AC-25.06/07/10 boundary: 29 days and exactly 30 days kept; past 30 days purged with all versions, audited", async () => {
    const start = h.now;
    const ids: Record<string, string> = {};
    for (const name of ["d29", "d30", "d31"]) {
      ids[name] = await make(REP1, `a-del-${name}`, "draft", { body: `<p>${name} v1</p>` });
      await updateArticle(h.ctx(), h.as(REP1), ids[name], { body: `<p>${name} v2</p>` });
      await updateArticle(h.ctx(), h.as(REP1), ids[name], { body: `<p>${name} v3</p>` });
    }
    // Deleted 29, 30 and 31 days before "now".
    for (const [name, days] of [["d31", 0], ["d30", 1], ["d29", 2]] as const) {
      h.setNow(new Date(start.getTime() + days * DAY));
      deleteArticle(h.ctx(), h.as(REP1), ids[name]);
    }
    h.setNow(new Date(start.getTime() + 31 * DAY));

    const purged = await purgeDeletedArticles({ db: h.db, now: h.now, contentStore: h.contentStore, mediaStore: h.mediaStore });
    expect(purged).toBe(1);
    expect(h.db.select().from(articles).where(eq(articles.id, ids.d31)).get()).toBeUndefined();
    expect(h.db.select().from(contentVersions).where(eq(contentVersions.articleId, ids.d31)).all()).toHaveLength(0);
    const filesOf = (articleId: string) => {
      try {
        return readdirSync(path.join(h.contentDir, "articles", articleId));
      } catch {
        return [];
      }
    };
    expect(filesOf(ids.d31)).toEqual([]);
    expect(filesOf(ids.d30)).toHaveLength(3);
    expect(listAuditLog(h.db, { action: "article.purge" }).rows[0]).toMatchObject({ actorLabel: "system:article-purge", targetId: ids.d31 });

    // Exactly 30 days: still restorable.
    restoreArticle(h.ctx(), h.as(ADM1), ids.d30);
    expect(row(ids.d30).status).toBe("draft");
    restoreArticle(h.ctx(), h.as(ADM1), ids.d29);
    expect(() => restoreArticle(h.ctx(), h.as(ADM1), ids.d31)).toThrow(expect.objectContaining({ code: "not_found" }));
  });

  it("AC-25.08 purge deletes orphan images and keeps shared ones", async () => {
    const shared = await uploadImage(h.ctx(), h.as(REP1), png());
    const orphan = await uploadImage(h.ctx(), h.as(REP1), png());
    const keep = await make(REP1, "a-pub", "draft", { body: `<p>共有</p><img src="${shared.url}" alt="共有">` });
    const del = await make(REP1, "a-del", "draft", { coverImageUrl: orphan.url, body: `<p>削除</p><img src="${shared.url}" alt="共有">` });
    deleteArticle(h.ctx(), h.as(REP1), del);
    h.advance(31 * DAY);

    await purgeDeletedArticles({ db: h.db, now: h.now, contentStore: h.contentStore, mediaStore: h.mediaStore });

    expect(await h.mediaStore.exists(orphan.key)).toBe(false);
    expect(await h.mediaStore.exists(shared.key)).toBe(true);
    expect(row(keep).status).toBe("draft");
  });
});

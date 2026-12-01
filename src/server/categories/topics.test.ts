import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createRevision, updateArticle } from "@/server/articles/articles";
import { listAuditLog } from "@/server/audit/audit-log";
import {
  createTopic,
  deleteTopic,
  listTopicsForAdmin,
  listVisibleTopics,
  mergeTopic,
  moveTopic,
  renameTopic,
  setTopicHidden,
  topicChoicesByCategory,
} from "@/server/categories/topics";
import { articleRevisions, auditLog, topics } from "@/server/db/schema";
import { categoryTopics, listPublished } from "@/server/reading/reading";
import { articleRow, makeArticle } from "@/server/testing/article-fixtures";
import { createHarness, type Harness } from "@/server/testing/test-context";

let h: Harness;
beforeEach(async () => {
  h = await createHarness();
  // Start technology from an empty list (the harness seeds test topics everywhere).
  h.db.delete(topics).where(eq(topics.categoryId, "cat-technology")).run();
});
afterEach(() => h.close());

const ADMIN = "admin1@test.local";
const REP = "reporter1@test.local";
const TECH = "cat-technology";
const names = () => listVisibleTopics(h.db, TECH).map((t) => t.name);
const add = (name: string) => createTopic(h.ctx(), h.as(ADMIN), TECH, name);

describe("US-61 manage sub-topics", () => {
  it("AC-61.01 an admin defines an ordered, unique list per category", () => {
    for (const n of ["半導体", "生成AI", "DX・IT"]) add(n);
    expect(names()).toEqual(["半導体", "生成AI", "DX・IT"]);
    expect(() => add("半導体")).toThrow(expect.objectContaining({ fields: { name: expect.any(String) } }));
    expect(() => add("")).toThrow(expect.objectContaining({ code: "validation" }));
    expect(() => add("あ".repeat(31))).toThrow(expect.objectContaining({ code: "validation" }));
    // The same name may exist in another category.
    expect(createTopic(h.ctx(), h.as(ADMIN), "cat-markets", "テクノロジー株").name).toBe("テクノロジー株");
    const generative = listVisibleTopics(h.db, TECH)[1];
    moveTopic(h.ctx(), h.as(ADMIN), generative.id, "up");
    expect(names()).toEqual(["生成AI", "半導体", "DX・IT"]);
    expect(listAuditLog(h.db, { action: "topic.create" }).total).toBe(4);
  });

  it("AC-61.02 articles take a topic from the list of their category only (ASM-07)", async () => {
    add("量子");
    const id = await makeArticle(h, REP, "chip-news", "draft", { categoryId: TECH, topic: "量子" });
    expect(articleRow(h, id).topic).toBe("量子");
    await expect(updateArticle(h.ctx(), h.as(REP), id, { topic: "自由入力" })).rejects.toMatchObject({ fields: { topic: expect.any(String) } });
    // A topic of another category is refused too.
    await expect(updateArticle(h.ctx(), h.as(REP), id, { categoryId: "cat-economy", topic: "量子" })).rejects.toMatchObject({ fields: { topic: expect.any(String) } });
    await updateArticle(h.ctx(), h.as(REP), id, { topic: "" });
    expect(articleRow(h, id).topic).toBeNull();
    expect(topicChoicesByCategory(h.db)[TECH]).toEqual(["量子"]);
  });

  it("AC-61.03 merging moves every article, draft and revision to the target", async () => {
    const dx = add("DX");
    const dxIt = add("DX・IT");
    const published = await makeArticle(h, REP, "dx-one", "published", { categoryId: TECH, topic: "DX" });
    const draft = await makeArticle(h, REP, "dx-two", "draft", { categoryId: TECH, topic: "DX" });
    await createRevision(h.ctx(), h.as(REP), published);
    mergeTopic(h.ctx(), h.as(ADMIN), dx.id, dxIt.id);

    expect(articleRow(h, published).topic).toBe("DX・IT");
    expect(articleRow(h, draft).topic).toBe("DX・IT");
    expect(h.db.select().from(articleRevisions).where(eq(articleRevisions.articleId, published)).all().every((r) => r.topic === "DX・IT")).toBe(true);
    expect(names()).toEqual(["DX・IT"]);
    expect(categoryTopics(h.ctx(), TECH)).toEqual(["DX・IT"]);
    expect(() => mergeTopic(h.ctx(), h.as(ADMIN), dxIt.id, dxIt.id)).toThrow(expect.objectContaining({ code: "validation" }));
  });

  it("AC-61.04 renaming updates its articles and the filter", async () => {
    const ai = add("生成AI");
    for (const s of ["ai-a", "ai-b", "ai-c"]) await makeArticle(h, REP, s, "published", { categoryId: TECH, topic: "生成AI" });
    renameTopic(h.ctx(), h.as(ADMIN), ai.id, "生成AI・LLM");
    expect(listPublished(h.ctx(), { categoryId: TECH, topic: "生成AI・LLM" }).total).toBe(3);
    expect(listPublished(h.ctx(), { categoryId: TECH, topic: "生成AI" }).total).toBe(0);
    expect(h.db.select().from(auditLog).where(eq(auditLog.action, "topic.rename")).get()?.note).toContain("生成AI→生成AI・LLM (3 articles)");
  });

  it("AC-61.05 a used topic cannot be deleted, only hidden; articles keep it", async () => {
    const chip = add("半導体");
    const unused = add("量子");
    const id = await makeArticle(h, REP, "chip-story", "published", { categoryId: TECH, topic: "半導体" });
    expect(() => deleteTopic(h.ctx(), h.as(ADMIN), chip.id)).toThrow(expect.objectContaining({ code: "conflict", reason: "topic_in_use" }));
    setTopicHidden(h.ctx(), h.as(ADMIN), chip.id, true);
    expect(names()).toEqual(["量子"]);
    expect(articleRow(h, id).topic).toBe("半導体");
    expect(categoryTopics(h.ctx(), TECH)).toContain("半導体"); // the chip stays while published articles use it
    // The article can still be saved with the hidden topic it already has, but a new one cannot pick it.
    await expect(updateArticle(h.ctx(), h.as(REP), (await makeArticle(h, REP, "new-one", "draft", { categoryId: TECH })), { topic: "半導体" })).rejects.toMatchObject({
      fields: { topic: expect.any(String) },
    });
    deleteTopic(h.ctx(), h.as(ADMIN), unused.id);
    expect(listTopicsForAdmin(h.ctx(), h.as(ADMIN), TECH).topics.map((t) => t.name)).toEqual(["半導体"]);
  });

  it("AC-61.06 only admins and system admins manage topics (PERM-24)", () => {
    const chip = add("半導体");
    for (const email of ["reviewer1@test.local", REP, "member_active@test.local"]) {
      const forbidden = expect.objectContaining({ code: "forbidden" });
      expect(() => listTopicsForAdmin(h.ctx(), h.as(email), TECH)).toThrow(forbidden);
      expect(() => createTopic(h.ctx(), h.as(email), TECH, "X")).toThrow(forbidden);
      expect(() => renameTopic(h.ctx(), h.as(email), chip.id, "X")).toThrow(forbidden);
      expect(() => setTopicHidden(h.ctx(), h.as(email), chip.id, true)).toThrow(forbidden);
      expect(() => deleteTopic(h.ctx(), h.as(email), chip.id)).toThrow(forbidden);
    }
    expect(() => createTopic(h.ctx(), h.anonymous, TECH, "X")).toThrow(expect.objectContaining({ code: "unauthenticated" }));
    expect(names()).toEqual(["半導体"]);
    expect(h.db.select().from(auditLog).where(and(eq(auditLog.action, "auth.permission_denied"))).all().filter((r) => r.note?.startsWith("topic.")).length).toBe(16);
  });
});

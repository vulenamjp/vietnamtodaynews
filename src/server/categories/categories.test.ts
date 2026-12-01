import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { listCategories } from "@/server/articles/articles";
import { listAuditLog } from "@/server/audit/audit-log";
import {
  createCategory,
  deleteCategory,
  listCategoriesForAdmin,
  listVisibleCategories,
  moveCategory,
  setCategoryHidden,
  updateCategory,
} from "@/server/categories/categories";
import { auditLog, categories } from "@/server/db/schema";
import { getCategoryBySlug, listCategoriesWithArticles } from "@/server/reading/reading";
import { articleRow, makeArticle } from "@/server/testing/article-fixtures";
import { createHarness, type Harness } from "@/server/testing/test-context";

let h: Harness;
beforeEach(async () => {
  h = await createHarness();
});
afterEach(() => h.close());

const ADMIN = "admin1@test.local";
const cat = (id: string) => h.db.select().from(categories).where(eq(categories.id, id)).get();
const navSlugs = () => listVisibleCategories(h.db).map((c) => c.slug);

describe("US-60 manage categories", () => {
  it("AC-60.01 an admin creates a category; it gets a page and goes last in the navigation", () => {
    const created = createCategory(h.ctx(), h.as(ADMIN), { name: "社会", slug: "society" });
    expect(created).toMatchObject({ name: "社会", slug: "society", hidden: false });
    expect(getCategoryBySlug(h.ctx(), "society")?.id).toBe(created.id);
    expect(navSlugs().at(-1)).toBe("society");
  });

  it("AC-60.02 duplicate and malformed slugs are refused", () => {
    const before = h.db.select().from(categories).all().length;
    for (const slug of ["technology", "Tech!", "a", "-bad-", "x".repeat(41)]) {
      expect(() => createCategory(h.ctx(), h.as(ADMIN), { name: "テスト", slug })).toThrow(
        expect.objectContaining({ code: "validation", fields: expect.objectContaining({ slug: expect.any(String) }) })
      );
    }
    expect(() => createCategory(h.ctx(), h.as(ADMIN), { name: " ", slug: "blank-name" })).toThrow(
      expect.objectContaining({ fields: expect.objectContaining({ name: expect.any(String) }) })
    );
    expect(h.db.select().from(categories).all()).toHaveLength(before);
  });

  it("AC-60.03 renaming changes the label, never the published article URL", async () => {
    const id = await makeArticle(h, "reporter1@test.local", "ai-chip-plant", "published", { categoryId: "cat-technology" });
    const slug = articleRow(h, id).slug;
    updateCategory(h.ctx(), h.as(ADMIN), "cat-technology", { name: "テクノロジー・IT", slug: "technology" });
    expect(cat("cat-technology")?.name).toBe("テクノロジー・IT");
    expect(listVisibleCategories(h.db).find((c) => c.id === "cat-technology")?.name).toBe("テクノロジー・IT");
    expect(articleRow(h, id).slug).toBe(slug);
  });

  it("AC-60.04 the slug changes only while nothing in the category was ever published (ASM-05)", async () => {
    const society = createCategory(h.ctx(), h.as(ADMIN), { name: "社会", slug: "society" });
    const draft = await makeArticle(h, "reporter1@test.local", "city-life", "draft", { categoryId: society.id });
    updateCategory(h.ctx(), h.as(ADMIN), society.id, { name: "社会", slug: "social" });
    expect(cat(society.id)?.slug).toBe("social");
    // A never-published draft follows the new section slug.
    expect(articleRow(h, draft).slug).toMatch(/^social-city-life-[a-z0-9]{8}$/);

    await makeArticle(h, "reporter1@test.local", "ai-chip-plant", "published", { categoryId: "cat-technology" });
    expect(() => updateCategory(h.ctx(), h.as(ADMIN), "cat-technology", { name: "テクノロジー", slug: "tech" })).toThrow(
      expect.objectContaining({ code: "validation", reason: "slug_in_use" })
    );
    expect(cat("cat-technology")?.slug).toBe("technology");
  });

  it("AC-60.05 reordering changes the navigation and the editor's list", () => {
    const society = createCategory(h.ctx(), h.as(ADMIN), { name: "社会", slug: "society" });
    const steps = navSlugs().length - 2; // from last to position 2
    for (let i = 0; i < steps; i++) moveCategory(h.ctx(), h.as(ADMIN), society.id, "up");
    expect(navSlugs()[1]).toBe("society");
    expect(listCategories(h.ctx()).map((c) => c.id)[1]).toBe(society.id);
    // Moving the first one up is a no-op.
    const first = listVisibleCategories(h.db)[0];
    moveCategory(h.ctx(), h.as(ADMIN), first.id, "up");
    expect(listVisibleCategories(h.db)[0].id).toBe(first.id);
    // Positions stay dense and unique.
    const positions = h.db.select().from(categories).all().map((c) => c.position).sort((a, b) => a - b);
    expect(positions).toEqual(positions.map((_, i) => i + 1));
  });

  it("AC-60.06 hiding removes the category from navigation and the editor, not its articles (ASM-06)", async () => {
    const id = await makeArticle(h, "reporter1@test.local", "column-one", "published", { categoryId: "cat-opinion" });
    setCategoryHidden(h.ctx(), h.as(ADMIN), "cat-opinion", true);
    expect(navSlugs()).not.toContain("opinion");
    expect(listCategories(h.ctx()).map((c) => c.id)).not.toContain("cat-opinion");
    // An article already in the hidden category still shows it in its own editor.
    expect(listCategories(h.ctx(), { includeId: "cat-opinion" }).map((c) => c.id)).toContain("cat-opinion");
    expect(getCategoryBySlug(h.ctx(), "opinion")).toBeFalsy();
    expect(listCategoriesWithArticles(h.ctx()).map((c) => c.slug)).not.toContain("opinion");
    expect(articleRow(h, id).status).toBe("published");

    setCategoryHidden(h.ctx(), h.as(ADMIN), "cat-opinion", false);
    expect(navSlugs()).toContain("opinion");
  });

  it("AC-60.07 a category with articles (any status) cannot be deleted; an empty one can", async () => {
    await makeArticle(h, "reporter1@test.local", "draft-only", "draft", { categoryId: "cat-technology" });
    expect(() => deleteCategory(h.ctx(), h.as(ADMIN), "cat-technology")).toThrow(expect.objectContaining({ code: "conflict", reason: "category_in_use" }));
    expect(cat("cat-technology")).toBeTruthy();

    const society = createCategory(h.ctx(), h.as(ADMIN), { name: "社会", slug: "society" });
    expect(listCategoriesForAdmin(h.ctx(), h.as(ADMIN)).find((c) => c.id === society.id)).toMatchObject({ deletable: true, articleCount: 0 });
    deleteCategory(h.ctx(), h.as(ADMIN), society.id);
    expect(cat(society.id)).toBeUndefined();
    expect(getCategoryBySlug(h.ctx(), "society")).toBeFalsy();
  });

  it("AC-60.08 only admins and system admins manage categories (PERM-24)", () => {
    const society = createCategory(h.ctx(), h.as("sysadmin1@test.local"), { name: "社会", slug: "society" });
    const deniedBefore = listAuditLog(h.db, { result: "denied" }).total;
    for (const email of ["reviewer1@test.local", "reporter1@test.local", "member_active@test.local"]) {
      const actor = h.as(email);
      const forbidden = expect.objectContaining({ code: "forbidden" });
      expect(() => listCategoriesForAdmin(h.ctx(), actor)).toThrow(forbidden);
      expect(() => createCategory(h.ctx(), actor, { name: "X", slug: "xx" })).toThrow(forbidden);
      expect(() => updateCategory(h.ctx(), actor, society.id, { name: "X", slug: "society" })).toThrow(forbidden);
      expect(() => moveCategory(h.ctx(), actor, society.id, "up")).toThrow(forbidden);
      expect(() => setCategoryHidden(h.ctx(), actor, society.id, true)).toThrow(forbidden);
      expect(() => deleteCategory(h.ctx(), actor, society.id)).toThrow(forbidden);
    }
    expect(() => createCategory(h.ctx(), h.anonymous, { name: "X", slug: "xx" })).toThrow(expect.objectContaining({ code: "unauthenticated" }));
    expect(listAuditLog(h.db, { result: "denied" }).total).toBeGreaterThanOrEqual(deniedBefore + 18);
    expect(cat(society.id)).toMatchObject({ name: "社会", hidden: false });
  });

  it("AC-60.09 every change is audited with old → new values", () => {
    const society = createCategory(h.ctx(), h.as(ADMIN), { name: "社会", slug: "society" });
    updateCategory(h.ctx(), h.as(ADMIN), society.id, { name: "社会・生活", slug: "society" });
    moveCategory(h.ctx(), h.as(ADMIN), society.id, "up");
    setCategoryHidden(h.ctx(), h.as(ADMIN), society.id, true);
    deleteCategory(h.ctx(), h.as(ADMIN), society.id);
    const rows = h.db.select().from(auditLog).where(and(eq(auditLog.targetType, "category"), eq(auditLog.result, "success"))).all();
    expect(rows.map((r) => r.action).sort()).toEqual(["category.create", "category.delete", "category.hide", "category.reorder", "category.update"]);
    expect(rows.find((r) => r.action === "category.update")?.note).toContain("社会→社会・生活");
  });
});

import { describe, expect, it } from "vitest";

import { plans } from "@/lib/news-data";

import { documentText, openPlaceholders } from "./placeholders";
import { legalDocuments, tokushoho } from "./documents";

describe("legal pages", () => {
  it("finds every open ［要記入］/［要確認］ marker", () => {
    const open = openPlaceholders();
    expect(open.length).toBeGreaterThan(0);
    expect(open.every((m) => /^［(要記入|要確認)：.+］$/.test(m))).toBe(true);
    expect(open).toContain("［要記入：販売事業者の正式名称（法人名）］");
  });

  it("states the 特商法 price from the same data as the subscribe page", () => {
    const standard = plans.find((p) => p.id === "standard")!;
    const text = documentText(tokushoho).join("\n");
    expect(text).toContain(`${standard.price.monthly}円（税込）／1か月`);
    const annualTotal = (Number(standard.price.annual.replace(/,/g, "")) * 12).toLocaleString("ja-JP");
    expect(text).toContain(`${annualTotal}円（税込）／1年`);
  });

  it("has the items 特定商取引法 第11条 requires", () => {
    const labels = tokushoho.sections.flatMap((s) => s.blocks.flatMap((b) => (typeof b === "object" && "table" in b ? b.table.map(([l]) => l) : [])));
    for (const required of ["販売事業者", "運営統括責任者", "所在地", "電話番号", "販売価格", "商品代金以外の必要料金", "お支払い方法", "お支払い時期", "サービスの提供時期", "解約・返品"]) {
      expect(labels, required).toContain(required);
    }
  });

  it("every document has a unique slug and at least one section", () => {
    const docs = Object.values(legalDocuments);
    expect(new Set(docs.map((d) => d.slug)).size).toBe(docs.length);
    expect(docs.every((d) => d.sections.length > 0)).toBe(true);
  });
});

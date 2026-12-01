import { describe, expect, it } from "vitest";

import { buildPreview, countVisibleChars } from "@/server/content/preview";

const options = { maxChars: 300, divisor: 3 };
/** `n` visible characters in 10-character sentences ending in 。, plus a remainder without a mark. */
const sentences = (n: number) => {
  const parts: string[] = [];
  for (let i = 0; i < Math.floor(n / 10); i++) parts.push(`${String(i % 10).repeat(9)}。`);
  return `<p>${parts.join("")}${"あ".repeat(n % 10)}</p>`;
};
/** `n` characters with no sentence end at all. */
const plain = (n: number) => `<p>${"字".repeat(n)}</p>`;
const visible = (html: string) => countVisibleChars(html.replace(/…/g, ""));

describe("US-40 preview formula", () => {
  it.each([
    ["AC-40.02", 600, 200],
    ["AC-40.03", 900, 300],
    ["AC-40.04", 3000, 300],
    ["AC-40.05", 90, 30],
  ])("%s %i characters → exactly %i", (_id, total, limit) => {
    const result = buildPreview(sentences(total), options);
    expect(result).toMatchObject({ totalChars: total, limit, previewChars: limit, truncated: true });
    expect(visible(result.html)).toBe(limit);
  });

  it("AC-40.06 0 and 1 character articles give an empty preview without error", () => {
    const empty = buildPreview("<p></p><p> </p>", options);
    expect(empty).toMatchObject({ totalChars: 0, previewChars: 0 });
    expect(countVisibleChars(empty.html)).toBe(0);
    const one = buildPreview("<p>字</p>", options);
    expect(one).toMatchObject({ totalChars: 1, limit: 0, previewChars: 0, html: "" });
  });

  it("AC-40.07 whitespace, tags and attributes are not counted", () => {
    const noisy = `<div>\n\t<p class="x" data-y="z">${"字".repeat(300)}</p>\n  <h2 id="h">${"字".repeat(150)}</h2>\t<p>  ${"字".repeat(150)}  </p></div>`;
    expect(countVisibleChars(noisy)).toBe(600);
    expect(buildPreview(noisy, options).previewChars).toBe(200);
  });

  it("AC-40.08 a grapheme cluster at the cut is never split", () => {
    const family = "👨‍👩‍👧";
    const html = `<p>${"字".repeat(29)}${family}${"字".repeat(60)}</p>`; // 90 graphemes → limit 30
    const result = buildPreview(html, options);
    expect(result.html).toContain(family);
    expect(result.html).not.toContain("�");
    expect(visible(result.html)).toBe(30);
  });

  it("AC-40.09 ends at the last 。！？ inside the limit, even in an earlier paragraph", () => {
    const html = `<p>${"字".repeat(150)}！</p><p>${"字".repeat(449)}</p>`; // 600 → limit 200, mark at 151
    const result = buildPreview(html, options);
    expect(result.previewChars).toBe(151);
    expect(result.html).toBe(`<p>${"字".repeat(150)}！</p>`);
  });

  it("AC-40.10 no sentence end: cut at exactly N and end with …", () => {
    const result = buildPreview(plain(600), options);
    expect(result).toMatchObject({ previewChars: 200, endsWithEllipsis: true });
    expect(result.html.endsWith("…</p>")).toBe(true);
    expect(visible(result.html)).toBe(200);
  });

  it("AC-40.11/12 the locked part, later images and tables are gone; tags are closed", () => {
    // 60 + 13 + 1 + 100 = 174 characters → N = 58: the cut falls inside <strong>.
    const html = `<p><strong>${"字".repeat(60)}</strong>LOCKED-MARKER</p><img src="/media/images/x.png" alt="x"><table><tr><td>表</td></tr></table><p>${"字".repeat(100)}</p>`;
    const result = buildPreview(html, options);
    expect(result.html).not.toContain("LOCKED-MARKER");
    expect(result.html).not.toContain("<img");
    expect(result.html).not.toContain("<table");
    expect(result.html.match(/<strong>/g)?.length).toBe(result.html.match(/<\/strong>/g)?.length);
  });

  it("graphemes count once; entities are characters", () => {
    expect(countVisibleChars("<p>a b\n c</p><p>  </p>")).toBe(3);
    expect(countVisibleChars("<p>&amp;&lt;</p>")).toBe(2);
  });
});

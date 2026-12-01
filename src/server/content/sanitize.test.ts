import { describe, expect, it } from "vitest";

import { sanitizeArticleHtml } from "@/server/content/sanitize";

describe("US-51 sanitize HTML", () => {
  it("AC-51.02 removes <script> tags and their content, keeps surrounding text", () => {
    const out = sanitizeArticleHtml('<p>Before</p><script>alert("x")</script><p>After</p>');
    expect(out).toBe("<p>Before</p><p>After</p>");
    expect(out).not.toMatch(/<script|alert/i);
  });

  it("AC-51.02 also removes script variants (case, attributes, nested in allowed tags)", () => {
    const out = sanitizeArticleHtml('<p>a<SCRIPT type="module">evil()</SCRIPT>b</p><div><script src="//x"></script></div>');
    expect(out).not.toMatch(/script|evil/i);
    expect(out).toContain("ab");
  });

  it("AC-51.03 removes on* event handlers but keeps the tag and its text", () => {
    const out = sanitizeArticleHtml(
      '<p onclick="steal()">Click</p><img src="https://cdn.example/a.jpg" alt="A" onerror="x()" onload="y()"><a href="https://x.example" onmouseover="z()">link</a>'
    );
    expect(out).not.toMatch(/\son\w+=/i);
    expect(out).toContain("<p>Click</p>");
    expect(out).toContain('alt="A"');
    expect(out).toContain(">link</a>");
  });

  it.each([
    '<a href="javascript:alert(1)">x</a>',
    '<a href="JaVaScRiPt:alert(1)">x</a>',
    '<a href=" javascript:alert(1)">x</a>',
    '<a href="&#106;avascript:alert(1)">x</a>',
    '<a href="java\tscript:alert(1)">x</a>',
    '<img src="javascript:alert(1)" alt="x">',
    '<a href="data:text/html;base64,PHNjcmlwdD4=">x</a>',
    '<a href="vbscript:msgbox(1)">x</a>',
  ])("AC-51.04 strips dangerous URL %s", (payload) => {
    const out = sanitizeArticleHtml(payload);
    expect(out).not.toMatch(/javascript:|data:|vbscript:/i);
  });

  it("AC-51.05 keeps allowlisted content intact", () => {
    const valid = [
      "<h2>Subheading</h2>",
      "<p>Paragraph with <strong>bold</strong>, <em>italic</em> and a <a href=\"https://example.com/page\">safe link</a>.</p>",
      '<figure><img src="https://cdn.example/photo.jpg" alt="Photo" width="640" height="360" loading="lazy" /><figcaption>Caption</figcaption></figure>',
      "<table><thead><tr><th scope=\"col\">Year</th></tr></thead><tbody><tr><td>2026</td></tr></tbody></table>",
      "<ul><li>One</li></ul><blockquote>Quote</blockquote>",
    ].join("");
    const out = sanitizeArticleHtml(valid);

    for (const fragment of [
      "<h2>Subheading</h2>",
      "<strong>bold</strong>",
      "<em>italic</em>",
      '<a href="https://example.com/page">safe link</a>',
      'src="https://cdn.example/photo.jpg"',
      'alt="Photo"',
      "<figcaption>Caption</figcaption>",
      '<th scope="col">Year</th>',
      "<td>2026</td>",
      "<li>One</li>",
      "<blockquote>Quote</blockquote>",
    ]) {
      expect(out).toContain(fragment);
    }
  });

  it("AC-51.06 removes tags and attributes outside the allowlist", () => {
    const out = sanitizeArticleHtml(
      '<p style="color:red" class="x" id="y" data-track="1">Text</p><iframe src="https://x.example"></iframe><form><input name="q"></form><marquee>m</marquee>'
    );
    expect(out).not.toMatch(/style=|class=|id=|data-track|<iframe|<form|<input|<marquee/i);
    expect(out).toContain("<p>Text</p>");
  });

  it("forces rel=noopener on links opened in a new tab and drops other targets", () => {
    expect(sanitizeArticleHtml('<a href="https://x.example" target="_blank">x</a>')).toBe(
      '<a href="https://x.example" target="_blank" rel="noopener noreferrer">x</a>'
    );
    expect(sanitizeArticleHtml('<a href="https://x.example" target="_top" rel="opener">x</a>')).toBe(
      '<a href="https://x.example">x</a>'
    );
  });

  it("is idempotent, so re-checking a derived fragment is safe (AC-51.08)", () => {
    const once = sanitizeArticleHtml('<p onclick="x()">a <script>b</script><a href="javascript:c">d</a></p>');
    expect(sanitizeArticleHtml(once)).toBe(once);
  });

  it("closes dangling tags in a cut fragment (AC-51.08)", () => {
    expect(sanitizeArticleHtml("<p>Cut here <strong>mid")).toBe("<p>Cut here <strong>mid</strong></p>");
  });
});

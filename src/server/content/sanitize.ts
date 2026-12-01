import "server-only";

import sanitizeHtml from "sanitize-html";

/**
 * Article HTML sanitizer (US-51). Runs on save, before anything reaches the
 * content store (AC-51.01), and again on every derived fragment such as the
 * preview cut (AC-51.07, AC-51.08).
 *
 * Allowlist policy: anything not listed is removed. Disallowed tags are
 * dropped together with their text when they are non-text tags (script,
 * style, …) and unwrapped otherwise, so ordinary text survives.
 */

export const allowedTags = [
  "p",
  "h2",
  "h3",
  "h4",
  "blockquote",
  "ul",
  "ol",
  "li",
  "hr",
  "br",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "sub",
  "sup",
  "small",
  "mark",
  "cite",
  "q",
  "abbr",
  "time",
  "code",
  "pre",
  "a",
  "figure",
  "figcaption",
  "img",
  "table",
  "caption",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "th",
  "td",
] as const;

const options: sanitizeHtml.IOptions = {
  allowedTags: [...allowedTags],
  allowedAttributes: {
    a: ["href", "title", "target", "rel"],
    img: ["src", "alt", "width", "height", "loading"],
    abbr: ["title"],
    time: ["datetime"],
    q: ["cite"],
    th: ["colspan", "rowspan", "scope"],
    td: ["colspan", "rowspan"],
    ol: ["start"],
  },
  // No javascript:, data:, vbscript: … anywhere (AC-51.04).
  allowedSchemes: ["http", "https", "mailto"],
  allowedSchemesByTag: { img: ["https", "http"] },
  allowedSchemesAppliedToAttributes: ["href", "src", "cite"],
  allowProtocolRelative: false,
  allowedIframeHostnames: [],
  disallowedTagsMode: "discard",
  // Drop the content of these tags entirely, not just the tags.
  nonTextTags: ["script", "style", "textarea", "option", "noscript", "iframe", "object", "embed", "template", "svg", "math"],
  enforceHtmlBoundary: false,
  parseStyleAttributes: false,
  transformTags: {
    a: (tagName, attribs) => {
      const next: sanitizeHtml.Attributes = { ...attribs };
      if (next.target && next.target !== "_blank") delete next.target;
      // External links opened in a new tab must not get window.opener.
      if (next.target === "_blank") next.rel = "noopener noreferrer";
      else delete next.rel;
      return { tagName, attribs: next };
    },
    img: (tagName, attribs) => ({ tagName, attribs: { ...attribs, loading: "lazy" } }),
  },
  exclusiveFilter: (frame) => frame.tag === "img" && !frame.attribs.src,
};

export function sanitizeArticleHtml(html: string): string {
  return sanitizeHtml(html, options).trim();
}

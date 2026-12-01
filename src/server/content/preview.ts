import "server-only";

import render from "dom-serializer";
import { parseDocument } from "htmlparser2";
import { Text, type ChildNode, type Element } from "domhandler";

import { sanitizeArticleHtml } from "@/server/content/sanitize";

/**
 * Anonymous preview (US-40, DEC-01): the beginning of the body, of length
 * N = min(⌊total / divisor⌋, maxChars) visible characters.
 *
 * - Characters are grapheme clusters; whitespace and markup do not count
 *   (AC-40.07/08).
 * - The cut moves back to the last 。！？ within the first N characters, so the
 *   preview ends on a full sentence (AC-40.09). With no such mark it is cut
 *   at exactly N characters and "…" is appended (AC-40.10).
 * - Nothing after the cut point is kept: later text, images and tables are
 *   dropped, and the result is re-sanitized, which also closes open tags
 *   (AC-40.12, AC-51.08). The locked part never leaves this function.
 */

export type PreviewResult = {
  html: string;
  totalChars: number;
  /** N from the formula. */
  limit: number;
  /** Visible characters of body text kept (the added "…" is not counted). */
  previewChars: number;
  /** True when part of the body was withheld. */
  truncated: boolean;
  endsWithEllipsis: boolean;
};

const segmenter = new Intl.Segmenter("ja", { granularity: "grapheme" });
const graphemes = (text: string) => Array.from(segmenter.segment(text), (s) => s.segment);
const isSpace = (g: string) => /^\s+$/u.test(g);
const SENTENCE_END = new Set(["。", "！", "？"]);
const parse = (html: string) => parseDocument(html ?? "", { decodeEntities: true });

/** Visible characters of the body, in order (whitespace excluded). */
function visibleSequence(nodes: ChildNode[], out: string[] = []): string[] {
  for (const node of nodes) {
    if (node instanceof Text) out.push(...graphemes(node.data).filter((g) => !isSpace(g)));
    else if ("children" in node) visibleSequence(node.children as ChildNode[], out);
  }
  return out;
}

export function countVisibleChars(html: string): number {
  return visibleSequence(parse(html).children as ChildNode[]).length;
}

export function previewLimit(total: number, options: { maxChars: number; divisor: number }): number {
  return Math.min(Math.floor(total / options.divisor), options.maxChars);
}

/** Keeps the first `keep` visible characters of the tree and drops everything after them. */
function truncateTree(nodes: ChildNode[], keep: number): { nodes: ChildNode[]; last: Text | null } {
  let budget = keep;
  let done = false;
  let last: Text | null = null;

  const walk = (list: ChildNode[]): ChildNode[] => {
    const kept: ChildNode[] = [];
    for (const node of list) {
      if (done) break;
      if (node instanceof Text) {
        const parts = graphemes(node.data);
        const out: string[] = [];
        for (const g of parts) {
          if (!isSpace(g)) {
            if (budget === 0) {
              done = true;
              break;
            }
            budget -= 1;
          }
          out.push(g);
        }
        node.data = out.join("");
        if (node.data) {
          last = node;
          kept.push(node);
        }
        continue;
      }
      if ("children" in node) {
        // An element that would start after the cut is dropped entirely (images, tables, …).
        if (budget === 0) {
          done = true;
          break;
        }
        const element = node as Element;
        element.children = walk(element.children as ChildNode[]);
        if (element.children.length > 0 || element.name === "br") kept.push(element);
        continue;
      }
      kept.push(node);
    }
    return kept;
  };

  return { nodes: walk(nodes), last };
}

export function buildPreview(html: string, options: { maxChars: number; divisor: number }): PreviewResult {
  const sequence = visibleSequence(parse(html).children as ChildNode[]);
  const totalChars = sequence.length;
  const limit = previewLimit(totalChars, options);
  if (limit >= totalChars) {
    return { html: sanitizeArticleHtml(html), totalChars, limit, previewChars: totalChars, truncated: false, endsWithEllipsis: false };
  }

  // Last sentence end within the first `limit` visible characters.
  let cut = -1;
  for (let i = limit - 1; i >= 0; i--) {
    if (SENTENCE_END.has(sequence[i])) {
      cut = i + 1;
      break;
    }
  }
  const keep = cut > 0 ? cut : limit;
  const { nodes, last } = truncateTree(parse(html).children as ChildNode[], keep);
  const endsWithEllipsis = cut <= 0 && keep > 0;
  if (endsWithEllipsis && last) (last as Text).data = `${(last as Text).data.trimEnd()}…`;

  const out = keep > 0 ? sanitizeArticleHtml(render(nodes, { encodeEntities: "utf8" })) : "";
  return { html: out, totalChars, limit, previewChars: keep, truncated: true, endsWithEllipsis };
}

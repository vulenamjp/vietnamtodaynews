import "server-only";

import { textContent } from "domutils";
import { parseDocument } from "htmlparser2";
import type { ChildNode, Element } from "domhandler";

/**
 * Block-level comparison of a revision against the published version
 * (AC-31.04). Each paragraph / heading / list item / caption is a block;
 * unchanged blocks are reported as "same" and are not highlighted.
 */

export type DiffLine = { type: "same" | "added" | "removed"; tag: string; text: string };

const BLOCKS = new Set(["p", "h2", "h3", "h4", "li", "blockquote", "figcaption", "caption", "td", "th", "pre"]);

export function htmlBlocks(html: string): { tag: string; text: string }[] {
  const out: { tag: string; text: string }[] = [];
  const walk = (nodes: ChildNode[]) => {
    for (const node of nodes) {
      if (node.type !== "tag") continue;
      const element = node as Element;
      if (BLOCKS.has(element.name)) {
        const text = textContent(element).replace(/\s+/g, " ").trim();
        if (text) out.push({ tag: element.name, text });
        if (element.name !== "li" && element.name !== "blockquote") continue;
      }
      if (element.name === "img") {
        const src = element.attribs.src ?? "";
        out.push({ tag: "img", text: `［画像］${element.attribs.alt || src.split("/").pop() || ""}` });
        continue;
      }
      walk(element.children as ChildNode[]);
    }
  };
  walk(parseDocument(html ?? "").children as ChildNode[]);
  return out;
}

/** LCS diff over blocks (bodies are short, O(n·m) is fine). */
export function diffBlocks(before: { tag: string; text: string }[], after: { tag: string; text: string }[]): DiffLine[] {
  const n = before.length;
  const m = after.length;
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i][j] = before[i].text === after[j].text ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (before[i].text === after[j].text) {
      lines.push({ type: "same", ...after[j] });
      i++;
      j++;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      lines.push({ type: "removed", ...before[i++] });
    } else {
      lines.push({ type: "added", ...after[j++] });
    }
  }
  while (i < n) lines.push({ type: "removed", ...before[i++] });
  while (j < m) lines.push({ type: "added", ...after[j++] });
  return lines;
}

export function diffHtml(beforeHtml: string, afterHtml: string): DiffLine[] {
  return diffBlocks(htmlBlocks(beforeHtml), htmlBlocks(afterHtml));
}

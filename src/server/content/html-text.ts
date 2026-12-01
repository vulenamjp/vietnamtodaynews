import "server-only";

import { getAttributeValue, textContent } from "domutils";
import { parseDocument } from "htmlparser2";
import type { Element } from "domhandler";

/** Plain text of an HTML fragment (entities decoded, tags dropped). */
export function htmlToText(html: string): string {
  return textContent(parseDocument(html ?? "").children);
}

/** Visible characters, excluding whitespace (US-40 counting rule; also "is the body empty?" for AC-23.04). */
export function visibleCharCount(html: string): number {
  return [...htmlToText(html).replace(/\s+/gu, "")].length;
}

/** `src` of every <img> in the fragment. */
export function imageSources(html: string): string[] {
  const sources: string[] = [];
  const walk = (nodes: ReturnType<typeof parseDocument>["children"]) => {
    for (const node of nodes) {
      if (node.type === "tag") {
        const element = node as Element;
        if (element.name === "img") {
          const src = getAttributeValue(element, "src");
          if (src) sources.push(src);
        }
        walk(element.children);
      }
    }
  };
  walk(parseDocument(html ?? "").children);
  return sources;
}

/** Japanese reading speed used for the estimate when the author leaves it empty. */
const CHARS_PER_MINUTE = 500;

export function estimateReadingMinutes(html: string): number {
  return Math.max(1, Math.ceil(visibleCharCount(html) / CHARS_PER_MINUTE));
}

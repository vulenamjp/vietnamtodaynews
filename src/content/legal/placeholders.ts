import { CONFIRM_MARK, FILL_MARK } from "./company";
import { legalDocuments, type LegalBlock, type LegalDocument } from "./documents";

/** Matches ［要記入：…］ and ［要確認：…］ markers. */
export const PLACEHOLDER_RE = new RegExp(`［(${FILL_MARK}|${CONFIRM_MARK})：([^］]*)］`, "g");

const blockText = (block: LegalBlock): string[] =>
  typeof block === "string" ? [block] : "list" in block ? block.list : block.table.flat();

export function documentText(doc: LegalDocument): string[] {
  return [doc.title, doc.intro ?? "", ...doc.sections.flatMap((s) => [s.heading, ...s.blocks.flatMap(blockText)])];
}

/** Distinct open markers of one document (or all documents). */
export function openPlaceholders(doc?: LegalDocument): string[] {
  const docs = doc ? [doc] : Object.values(legalDocuments);
  const found = new Set<string>();
  for (const text of docs.flatMap(documentText)) for (const m of text.matchAll(PLACEHOLDER_RE)) found.add(m[0]);
  return [...found];
}

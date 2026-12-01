import type { Metadata } from "next";
import Link from "next/link";
import { Fragment } from "react";

import { SiteFrame } from "@/components/layout/site-frame";
import { openPlaceholders, PLACEHOLDER_RE } from "@/content/legal/placeholders";
import type { LegalBlock, LegalDocument } from "@/content/legal/documents";
import { footerLinks } from "@/lib/news-data";

/** Text with ［要記入：…］ / ［要確認：…］ markers highlighted; line breaks kept. */
export function LegalText({ value }: { value: string }) {
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const m of value.matchAll(PLACEHOLDER_RE)) {
    if (m.index > last) parts.push(value.slice(last, m.index));
    parts.push(
      <mark key={m.index} className="legal-placeholder rounded-sm bg-amber-100 px-1 font-semibold text-amber-900 dark:bg-amber-900/40 dark:text-amber-100">
        {m[0]}
      </mark>
    );
    last = m.index + m[0].length;
  }
  if (last < value.length) parts.push(value.slice(last));
  return <span className="whitespace-pre-line">{parts}</span>;
}

function Block({ block }: { block: LegalBlock }) {
  if (typeof block === "string") {
    return (
      <p className="font-body text-body-md leading-relaxed text-foreground">
        <LegalText value={block} />
      </p>
    );
  }
  if ("list" in block) {
    return (
      <ul className="flex list-disc flex-col gap-1 pl-6 font-body text-body-md leading-relaxed text-foreground">
        {block.list.map((item, i) => (
          <li key={i}>
            <LegalText value={item} />
          </li>
        ))}
      </ul>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse font-body text-body-md">
        <tbody>
          {block.table.map(([label, value]) => (
            <tr key={label} className="border-b border-border align-top">
              <th scope="row" className="w-1/3 bg-surface-low px-gutter-sm py-gutter-sm text-left font-label text-label-md text-on-surface-variant">
                {label}
              </th>
              <td className="px-gutter-sm py-gutter-sm text-foreground">
                <LegalText value={value} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Drafts with open placeholders are kept out of search engines. */
export function legalMetadata(doc: LegalDocument): Metadata {
  return { title: doc.title, description: doc.description, robots: openPlaceholders(doc).length ? { index: false } : undefined };
}

const related = [footerLinks.terms, footerLinks.privacy, footerLinks.tokusho, footerLinks.about];

export function LegalPage({ doc }: { doc: LegalDocument }) {
  const open = openPlaceholders(doc);
  return (
    <SiteFrame ticker={null}>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-gutter-lg px-page-margin py-gutter-lg">
        {open.length ? (
          <div role="note" className="rounded-sm border border-amber-300 bg-amber-50 p-gutter-md font-body text-body-md text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
            <strong>草案：</strong>このページには未確定の項目が {open.length} 件あります（ハイライト部分）。法務確認と項目の記入が済むまで公開しないでください。
          </div>
        ) : null}
        <header className="flex flex-col gap-gutter-sm border-b border-border pb-gutter-md">
          <h1 className="font-headline text-headline-lg text-foreground">{doc.title}</h1>
          {doc.intro ? (
            <p className="font-body text-body-md leading-relaxed text-on-surface-variant">
              <LegalText value={doc.intro} />
            </p>
          ) : null}
        </header>
        {doc.sections.map((section) => (
          <section key={section.heading} className="flex flex-col gap-gutter-sm">
            <h2 className="font-title text-title-lg text-foreground">{section.heading}</h2>
            {section.blocks.map((block, i) => (
              <Fragment key={i}>
                <Block block={block} />
              </Fragment>
            ))}
          </section>
        ))}
        <nav aria-label="関連ページ" className="flex flex-wrap gap-gutter-md border-t border-border pt-gutter-md">
          {related
            .filter((link) => link.href !== `/${doc.slug === "about" ? "about" : `legal/${doc.slug}`}`)
            .map((link) => (
              <Link key={link.href} href={link.href} className="font-label text-label-md text-primary hover:underline">
                {link.label}
              </Link>
            ))}
        </nav>
      </main>
    </SiteFrame>
  );
}

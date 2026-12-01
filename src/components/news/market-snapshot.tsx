import Link from "next/link";

import { Panel } from "@/components/news/panel";
import { Eyebrow, Figure } from "@/components/news/typography";
import type { MarketQuote } from "@/lib/news-data";
import { getDb } from "@/server/db/client";
import { readRateSet } from "@/server/fx/exchange-rates";
import { fxQuotes, fxSourceNote } from "@/server/fx/market-view";

type MarketSnapshotProps = {
  title: string;
  quotes: MarketQuote[];
  /** Time label shown in the header, e.g. "15:30" */
  asOf?: string;
  /** Source line under the figures, e.g. the exchange-rate source and date */
  note?: string | null;
  /** Header link, e.g. to the full comparison table */
  link?: { href: string; label: string };
};

/** Market figures card: label on the left, value and signed change on the right. */
export function MarketSnapshot({ title, quotes, asOf, note, link }: MarketSnapshotProps) {
  return (
    <Panel className="gap-gutter-sm">
      <header className="flex items-center justify-between border-b border-border pb-gutter-sm">
        <h2 className="font-title text-title-lg text-foreground">{title}</h2>
        {asOf ? <Eyebrow tone="muted">{asOf}</Eyebrow> : null}
        {link ? (
          <Link href={link.href} className="font-label text-label-md text-primary hover:underline">
            {link.label}
          </Link>
        ) : null}
      </header>
      <ul className="flex flex-col divide-y divide-border">
        {quotes.map((quote) => (
          <li key={quote.label} className="flex items-center justify-between gap-gutter-sm py-gutter-sm">
            <span className="font-body text-body-md text-foreground">{quote.label}</span>
            <div className="text-right">
              <Figure className="block">{quote.value}</Figure>
              <Figure tone={quote.direction === "flat" ? "muted" : quote.direction} className="block">
                {quote.change}
              </Figure>
            </div>
          </li>
        ))}
      </ul>
      {note ? <p className="font-body text-label-md text-on-surface-variant">{note}</p> : null}
    </Panel>
  );
}

/**
 * The 為替レート panel: the live exchange rates (US-69), the same stored
 * figures on every page (AC-69.08). Omitted before the first successful
 * fetch (AC-69.06).
 */
export function ExchangeRatePanel() {
  const rates = readRateSet(getDb());
  const quotes = fxQuotes(rates, "full");
  if (!quotes.length) return null;
  return <MarketSnapshot title="為替レート" quotes={quotes} note={fxSourceNote(rates)} link={{ href: "/markets/fx", label: "一覧を見る" }} />;
}

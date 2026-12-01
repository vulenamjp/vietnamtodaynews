import { ScrollRow } from "@/components/layout/scroll-row";
import { Figure, Eyebrow } from "@/components/news/typography";
import { cn } from "@/lib/utils";
import { getDb } from "@/server/db/client";
import { readRateSet } from "@/server/fx/exchange-rates";
import { fxQuotes, fxSourceNote } from "@/server/fx/market-view";

/**
 * Market strip above the masthead: the live exchange rates (US-69). The
 * source line is hidden on mobile. Nothing is rendered before the first
 * successful fetch (AC-69.06). Stock indicators are hidden (ASM-14).
 */
export function MarketTicker({ className }: { className?: string }) {
  const rates = readRateSet(getDb());
  const quotes = fxQuotes(rates, "short");
  if (!quotes.length) return null;
  const note = fxSourceNote(rates);
  return (
    <div className={cn("border-b border-border bg-surface-low", className)}>
      <ScrollRow className="mx-auto flex max-w-7xl items-center justify-between gap-gutter-md px-page-margin py-gutter-xs lg:gap-gutter-lg">
        <ul aria-label="為替レート" className="flex shrink-0 items-center gap-gutter-md lg:gap-gutter-lg">
          {quotes.map((quote) => (
            <li key={quote.label} className="flex items-center gap-gutter-xs">
              <Eyebrow tone="muted">{quote.label}</Eyebrow>
              <Figure>{quote.value}</Figure>
              <Figure tone={quote.direction === "flat" ? "muted" : quote.direction}>{quote.change}</Figure>
            </li>
          ))}
        </ul>
        {note ? (
          <Figure tone="muted" className="hidden shrink-0 lg:inline">
            {note}
          </Figure>
        ) : null}
      </ScrollRow>
    </div>
  );
}

import "server-only";

import type { Direction, MarketQuote } from "@/lib/news-data";
import { FX_CURRENCIES, type Currency, type RateSet } from "@/server/fx/exchange-rates";

/**
 * Turns the stored rate set into what the market components render
 * (US-69, US-70). Pure, so the formatting rules are unit-tested.
 */

/**
 * Pairs in the ticker and the 為替レート panel (US-69). Written BASE/QUOTE in
 * market convention: units of QUOTE per 1 BASE (EUR/JPY = yen per euro).
 */
export const TICKER_PAIRS: [Currency, Currency][] = [
  ["USD", "VND"],
  ["JPY", "VND"],
  ["EUR", "VND"],
  ["EUR", "JPY"],
];

export const CURRENCY_NAMES: Record<Currency, string> = { JPY: "日本円", USD: "米ドル", EUR: "ユーロ", VND: "ベトナムドン" };

/** Units of `to` per 1 unit of `from`. */
export const cross = (rates: Record<Currency, number>, from: Currency, to: Currency) => rates[to] / rates[from];

/**
 * Decimals for a value (AC-70.02): ≥ 1,000 → 0, ≥ 100 → 2, ≥ 1 → 4,
 * below 1 → four significant digits.
 */
export function decimalsFor(value: number): number {
  const v = Math.abs(value);
  if (v >= 1000) return 0;
  if (v >= 100) return 2;
  if (v >= 1) return 4;
  return 3 - Math.floor(Math.log10(v));
}

const number = (value: number, decimals: number) =>
  value.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

const signOf = (value: number) => (value > 0 ? "+" : value < 0 ? "-" : "");

export const formatRate = (value: number) => number(value, decimalsFor(value));

export type Change = { pct: string; abs: string; direction: Direction };

/** Change against the previous date, rounded to 0.01 %; 0.00 % or no previous rate is neutral (AC-69.02). */
export function changeOf(current: number, previous: number | null): Change | null {
  if (!previous) return null;
  const pct = Math.round((current / previous - 1) * 100 * 100) / 100;
  const decimals = decimalsFor(current);
  const diff = Number((current - previous).toFixed(decimals));
  return {
    pct: `${signOf(pct)}${Math.abs(pct).toFixed(2)}%`,
    abs: `${signOf(diff)}${number(Math.abs(diff), decimals)}`,
    direction: pct > 0 ? "up" : pct < 0 ? "down" : "flat",
  };
}

/**
 * Ticker / panel rows. `style: "short"` = percentage only (ticker);
 * `"full"` = absolute and percentage (panel). Empty before the first fetch.
 */
export function fxQuotes(set: RateSet | null, style: "short" | "full"): MarketQuote[] {
  if (!set) return [];
  return TICKER_PAIRS.map(([from, to]) => {
    const value = cross(set.rates, from, to);
    const change = changeOf(value, set.previous ? cross(set.previous, from, to) : null);
    return {
      label: `${from}/${to}`,
      value: formatRate(value),
      change: !change ? "—" : style === "short" ? change.pct : `${change.abs} (${change.pct})`,
      direction: change?.direction ?? "flat",
      compact: true,
    };
  });
}

export type MatrixCell = { to: Currency; value: string; change: Change | null } | { to: Currency; value: null; change: null };
export type MatrixRow = { from: Currency; cells: MatrixCell[] };

/** The comparison table (AC-70.01): row = 1 unit of `from`, column = amount in `to`; diagonal empty. */
export function fxMatrix(set: RateSet): MatrixRow[] {
  return FX_CURRENCIES.map((from) => ({
    from,
    cells: FX_CURRENCIES.map((to): MatrixCell => {
      if (from === to) return { to, value: null, change: null };
      const value = cross(set.rates, from, to);
      return { to, value: formatRate(value), change: changeOf(value, set.previous ? cross(set.previous, from, to) : null) };
    }),
  }));
}

const jpDate = (iso: string) => {
  const [, month, day] = iso.split("-").map(Number);
  return `${month}月${day}日`;
};

/** Source and date line (AC-69.03), or null when nothing is stored. */
export function fxSourceNote(set: RateSet | null): string | null {
  return set ? `為替：Frankfurter（参考中値）${jpDate(set.rateDate)}` : null;
}

import "server-only";

import { eq, notInArray } from "drizzle-orm";

import type { AppConfig } from "@/server/config";
import type { Db } from "@/server/db/client";
import { exchangeRates, jobState } from "@/server/db/schema";

/**
 * Exchange rates from Frankfurter (US-69 / US-70, https://frankfurter.dev, API v2).
 *
 * The "exchange-rates" job makes one USD-based request for a short daily
 * series and stores, per currency, the latest rate and the one on the previous
 * date. Every pair on the site (ticker, panel, comparison table) is derived
 * from this one set, so all figures agree (AC-69.08, AC-70.05).
 *
 * Pages only read the table (AC-69.04): a reader's browser never talks to
 * Frankfurter (AC-69.07), and an outage leaves the last good set in place
 * (AC-69.05).
 */

/** Display order of the comparison table (AC-70.01). */
export const FX_CURRENCIES = ["JPY", "USD", "EUR", "VND"] as const;
export type Currency = (typeof FX_CURRENCIES)[number];

const ANCHOR = "USD" as const;
const QUOTED = FX_CURRENCIES.filter((c) => c !== ANCHOR);
const storedPair = (currency: Currency) => `${ANCHOR}/${currency}`;

const JOB = "exchange-rates";
/** Calendar days requested; enough to find a previous date across long holidays. */
const SERIES_DAYS = 10;

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

/** Units of each currency per 1 USD (USD itself = 1). */
export type UsdRates = Record<Currency, number>;

/** One consistent rate set: all currencies on the same date. */
export type RateSet = { rateDate: string; rates: UsdRates; previous: UsdRates | null; fetchedAt: Date };

const isoDate = (date: Date) => date.toISOString().slice(0, 10);

/**
 * Fetches the USD-based series and returns the latest date on which every
 * currency has a valid rate, plus the date before it (for the change).
 */
export async function fetchRateSet(options: { baseUrl: string; now: Date; timeoutMs: number; fetch?: Fetch }): Promise<Omit<RateSet, "fetchedAt">> {
  const from = isoDate(new Date(options.now.getTime() - SERIES_DAYS * 24 * 60 * 60 * 1000));
  const url = `${options.baseUrl}/v2/rates?base=${ANCHOR}&quotes=${QUOTED.join(",")}&from=${from}`;
  let response: Response;
  try {
    response = await (options.fetch ?? fetch)(url, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(options.timeoutMs),
      cache: "no-store",
    });
  } catch (error) {
    throw new Error(error instanceof Error && error.name === "TimeoutError" ? "Frankfurter: timeout" : `Frankfurter: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!response.ok) throw new Error(`Frankfurter: HTTP ${response.status}`);

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error("Frankfurter: response is not JSON");
  }

  // date → currency → rate, keeping only rows that are exactly what was asked for.
  const byDate = new Map<string, Partial<UsdRates>>();
  for (const row of Array.isArray(body) ? body : []) {
    if (
      typeof row === "object" &&
      row !== null &&
      row.base === ANCHOR &&
      (QUOTED as string[]).includes(row.quote) &&
      typeof row.date === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(row.date) &&
      typeof row.rate === "number" &&
      Number.isFinite(row.rate) &&
      row.rate > 0
    ) {
      byDate.set(row.date, { ...byDate.get(row.date), [row.quote]: row.rate });
    }
  }
  const complete = [...byDate.entries()]
    .filter(([, rates]) => QUOTED.every((c) => rates[c] !== undefined))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, rates]) => ({ date, rates: { ...rates, [ANCHOR]: 1 } as UsdRates }));
  const latest = complete.at(-1);
  if (!latest) throw new Error(`Frankfurter: no date with valid rates for ${QUOTED.join(", ")}`);
  return { rateDate: latest.date, rates: latest.rates, previous: complete.at(-2)?.rates ?? null };
}

/**
 * Job body. Runs at most once per FX_REFRESH_MINUTES, counting failed
 * attempts too, so an outage is audited once per interval rather than every
 * runner tick. The set is stored all-or-nothing; a failure is rethrown so
 * the runner records `system.job_failed`. Returns the number of currencies stored.
 */
export async function refreshExchangeRates(ctx: { db: Db; now: Date; config: AppConfig; fetch?: Fetch }): Promise<number> {
  const { db, now, config } = ctx;
  const state = db.select().from(jobState).where(eq(jobState.name, JOB)).get();
  if (state && now.getTime() - state.lastAttemptAt.getTime() < config.fx.refreshMinutes * 60 * 1000) return 0;
  db.insert(jobState)
    .values({ name: JOB, lastAttemptAt: now, lastError: null })
    .onConflictDoUpdate({ target: jobState.name, set: { lastAttemptAt: now, lastError: null } })
    .run();

  let set: Omit<RateSet, "fetchedAt">;
  try {
    set = await fetchRateSet({ baseUrl: config.fx.apiBaseUrl, now, timeoutMs: config.fx.timeoutSeconds * 1000, fetch: ctx.fetch });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    db.update(jobState).set({ lastError: message }).where(eq(jobState.name, JOB)).run();
    throw error;
  }

  db.transaction((tx) => {
    for (const currency of QUOTED) {
      const values = { rate: set.rates[currency], previousRate: set.previous?.[currency] ?? null, rateDate: set.rateDate, fetchedAt: now };
      tx.insert(exchangeRates)
        .values({ pair: storedPair(currency), ...values })
        .onConflictDoUpdate({ target: exchangeRates.pair, set: values })
        .run();
    }
    // Rows of an older layout (e.g. "JPY/VND" fetched directly) would never be updated again.
    tx.delete(exchangeRates).where(notInArray(exchangeRates.pair, QUOTED.map(storedPair))).run();
  });
  return QUOTED.length;
}

/** The stored set, or null before the first successful fetch (AC-69.06, AC-70.07). */
export function readRateSet(db: Db): RateSet | null {
  const rows = new Map(db.select().from(exchangeRates).all().map((row) => [row.pair, row]));
  const stored = QUOTED.map((currency) => ({ currency, row: rows.get(storedPair(currency)) }));
  if (stored.some(({ row }) => !row)) return null;
  const first = stored[0].row!;
  if (stored.some(({ row }) => row!.rateDate !== first.rateDate)) return null;
  const rates = { [ANCHOR]: 1 } as UsdRates;
  const previous = { [ANCHOR]: 1 } as UsdRates;
  let hasPrevious = true;
  for (const { currency, row } of stored) {
    rates[currency] = row!.rate;
    if (row!.previousRate == null) hasPrevious = false;
    else previous[currency] = row!.previousRate;
  }
  return { rateDate: first.rateDate, rates, previous: hasPrevious ? previous : null, fetchedAt: first.fetchedAt };
}

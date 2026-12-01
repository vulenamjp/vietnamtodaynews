import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { loadConfig } from "@/server/config";
import type { Db } from "@/server/db/client";
import { exchangeRates, jobState } from "@/server/db/schema";
import { readRateSet, refreshExchangeRates, type RateSet } from "@/server/fx/exchange-rates";
import { changeOf, decimalsFor, formatRate, fxMatrix, fxQuotes, fxSourceNote } from "@/server/fx/market-view";
import { closeDb, createTestDb } from "@/server/testing/test-db";

/** US-69 / US-70: exchange rates from Frankfurter (stubbed; no network in tests). */

const NOW = new Date("2026-12-01T03:00:00Z");
const config = loadConfig({});

const day = (date: string, rates: Record<string, number>) => Object.entries(rates).map(([quote, rate]) => ({ date, base: "USD", quote, rate }));
// Reference data of US-70.
const SERIES = [
  ...day("2026-11-29", { EUR: 0.8625, JPY: 159.5, VND: 25870 }),
  ...day("2026-11-30", { EUR: 0.862, JPY: 159.62, VND: 25866 }),
  ...day("2026-12-01", { EUR: 0.8612, JPY: 159.7, VND: 25881 }),
];

let db: Db;
let urls: string[];

const stub =
  (respond: () => Response | Promise<Response> = () => Response.json(SERIES)) =>
  async (url: string) => {
    urls.push(url);
    return respond();
  };

beforeEach(() => {
  db = createTestDb();
  urls = [];
});
afterEach(() => closeDb(db));

const refresh = (fetch = stub(), now = NOW) => refreshExchangeRates({ db, now, config, fetch });
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60 * 1000);

describe("refresh job (AC-69.04, AC-69.05)", () => {
  it("makes one USD-based request and stores one consistent rate set", async () => {
    expect(await refresh()).toBe(3);
    expect(urls).toHaveLength(1);
    const url = new URL(urls[0]);
    expect(`${url.origin}${url.pathname}`).toBe("https://api.frankfurter.dev/v2/rates");
    expect(Object.fromEntries(url.searchParams)).toEqual({ base: "USD", quotes: "JPY,EUR,VND", from: "2026-11-21" });
    expect(readRateSet(db)).toEqual({
      rateDate: "2026-12-01",
      rates: { USD: 1, JPY: 159.7, EUR: 0.8612, VND: 25881 },
      previous: { USD: 1, JPY: 159.62, EUR: 0.862, VND: 25866 },
      fetchedAt: NOW,
    });
  });

  it("uses the latest date on which every currency has a rate", async () => {
    const partial = [...SERIES, ...day("2026-12-02", { JPY: 160, VND: 25900 })]; // EUR missing that day
    await refresh(stub(() => Response.json(partial)));
    expect(readRateSet(db)?.rateDate).toBe("2026-12-01");
  });

  it("fetches at most once per refresh interval (60 min default)", async () => {
    await refresh();
    expect(await refresh(stub(), later(59))).toBe(0);
    expect(urls).toHaveLength(1);
    expect(await refresh(stub(), later(60))).toBe(3);
    expect(urls).toHaveLength(2);
  });

  it.each([
    ["HTTP 500", () => new Response("oops", { status: 500 }), /HTTP 500/],
    ["HTTP 422", () => Response.json({ status: 422, message: "invalid currency" }, { status: 422 }), /HTTP 422/],
    ["not JSON", () => new Response("<html>", { status: 200 }), /not JSON/],
    ["invalid rates", () => Response.json([...day("2026-12-01", { EUR: -1, JPY: 160, VND: 25000 }), { date: "x", base: "USD", quote: "EUR", rate: 1 }]), /no date with valid rates/],
    ["a currency missing", () => Response.json(SERIES.filter((r) => r.quote !== "VND")), /no date with valid rates/],
    ["wrong base", () => Response.json(SERIES.map((r) => ({ ...r, base: "EUR" }))), /no date with valid rates/],
    ["timeout", () => Promise.reject(Object.assign(new Error("aborted"), { name: "TimeoutError" })), /timeout/],
  ])("%s keeps the last good set and fails once per interval", async (_name, bad, message) => {
    await refresh();
    const before = readRateSet(db);

    await expect(refresh(stub(bad), later(60))).rejects.toThrow(message);
    expect(readRateSet(db)).toEqual(before);
    expect(db.select().from(jobState).get()?.lastError).toMatch(message);
    // Within the interval the job does not try again, so the runner audits one failure, not one per tick.
    expect(await refresh(stub(bad), later(61))).toBe(0);
  });

  it("AC-69.06 / AC-70.07 nothing stored before the first success", async () => {
    await expect(refresh(stub(() => new Response("", { status: 500 })))).rejects.toThrow();
    expect(readRateSet(db)).toBeNull();
    expect(fxQuotes(readRateSet(db), "short")).toEqual([]);
  });

  it("drops rows of the older per-pair layout", async () => {
    db.insert(exchangeRates).values({ pair: "JPY/VND", rate: 162, previousRate: null, rateDate: "2026-11-30", fetchedAt: NOW }).run();
    await refresh();
    expect(db.select().from(exchangeRates).all().map((r) => r.pair).sort()).toEqual(["USD/EUR", "USD/JPY", "USD/VND"]);
  });
});

const SET: RateSet = {
  rateDate: "2026-12-01",
  rates: { USD: 1, JPY: 159.7, EUR: 0.8612, VND: 25881 },
  previous: { USD: 1, JPY: 159.62, EUR: 0.862, VND: 25866 },
  fetchedAt: NOW,
};

describe("ticker and panel (US-69)", () => {
  it("AC-69.01 / AC-69.02 USD/VND, JPY/VND, EUR/VND and EUR/JPY derived from the set", () => {
    expect(fxQuotes(SET, "short")).toEqual([
      { label: "USD/VND", value: "25,881", change: "+0.06%", direction: "up", compact: true },
      { label: "JPY/VND", value: "162.06", change: "+0.01%", direction: "up", compact: true },
      { label: "EUR/VND", value: "30,052", change: "+0.15%", direction: "up", compact: true },
      { label: "EUR/JPY", value: "185.44", change: "+0.14%", direction: "up", compact: true },
    ]);
    expect(fxQuotes(SET, "full")[0].change).toBe("+15 (+0.06%)");
  });

  it("AC-69.02 0.00 % or no previous rate is neutral", () => {
    expect(changeOf(25881, 25880)).toMatchObject({ pct: "0.00%", direction: "flat" });
    expect(fxQuotes({ ...SET, previous: null }, "full")[0]).toMatchObject({ change: "—", direction: "flat" });
  });

  it("AC-69.03 names the source and the rate date", () => {
    expect(fxSourceNote(SET)).toBe("為替：Frankfurter（参考中値）12月1日");
    expect(fxSourceNote(null)).toBeNull();
  });
});

describe("comparison table (US-70)", () => {
  it("AC-70.01 4 × 4 in JPY, USD, EUR, VND order, empty diagonal, cells are cross rates", () => {
    const matrix = fxMatrix(SET);
    expect(matrix.map((r) => r.from)).toEqual(["JPY", "USD", "EUR", "VND"]);
    expect(matrix.map((r) => r.cells.map((c) => c.value))).toEqual([
      [null, "0.006262", "0.005393", "162.06"],
      ["159.70", null, "0.8612", "25,881"],
      ["185.44", "1.1612", null, "30,052"],
      ["0.006171", "0.00003864", "0.00003328", null],
    ]);
  });

  it("AC-70.02 decimals by magnitude, at the boundaries", () => {
    expect([999.99, 1000, 99.99, 100, 1, 0.99, 0.000038].map(decimalsFor)).toEqual([2, 0, 4, 2, 4, 4, 8]);
    expect([25881, 159.7, 1.16117, 0.0062617, 0.000038638].map(formatRate)).toEqual(["25,881", "159.70", "1.1612", "0.006262", "0.00003864"]);
  });

  it("AC-70.03 each cell carries its own day-over-day change", () => {
    const usdRow = fxMatrix(SET)[1];
    expect(usdRow.cells.find((c) => c.to === "VND")?.change).toMatchObject({ pct: "+0.06%", direction: "up" });
    expect(usdRow.cells.find((c) => c.to === "EUR")?.change).toMatchObject({ pct: "-0.09%", direction: "down" });
  });

  it("AC-70.05 the table agrees with the ticker", () => {
    const matrix = fxMatrix(SET);
    const [usdVnd, jpyVnd, eurVnd, eurJpy] = fxQuotes(SET, "short");
    expect(matrix[1].cells[3].value).toBe(usdVnd.value);
    expect(matrix[0].cells[3].value).toBe(jpyVnd.value);
    expect(matrix[2].cells[3].value).toBe(eurVnd.value);
    expect(matrix[2].cells[0].value).toBe(eurJpy.value);
  });
});

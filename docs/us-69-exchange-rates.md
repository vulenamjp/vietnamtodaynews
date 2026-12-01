# US-69 / US-70 — Exchange rates (Frankfurter): status

Both stories were added and implemented on 2026-12-01 at the product owner's request. They are in `vietnam-today-news-user-stories-part4-additions-en.md`:
- US-69 (AC-69.01…08): live rates in the ticker and the 為替レート panel.
- US-70 (AC-70.01…07): the comparison table at `/markets/fx`.
- ASM-14/15 are confirmed.

## What exists

| Item | Where | Notes |
|---|---|---|
| Fetch job | `src/server/fx/exchange-rates.ts`, job `exchange-rates` in `src/server/jobs/runner.ts` | **One** request per run: `GET https://api.frankfurter.dev/v2/rates?base=USD&quotes=JPY,EUR,VND&from=<today−10 days>`. 10 s timeout, no key. It takes the latest date on which all three currencies have a rate, plus the date before it. The job is throttled to `FX_REFRESH_MINUTES` (60), counting failed attempts too. |
| Storage | `exchange_rates` (rows `USD/JPY`, `USD/EUR`, `USD/VND`), `job_state` (migration 0018) | Stored all-or-nothing in one transaction, so the set is always one consistent date. Pages read only this table; they never call Frankfurter (AC-69.04, AC-69.07). |
| Derivation | `src/server/fx/market-view.ts` | Every pair is a cross of the USD-based set: `rate(X→Y) = USD→Y / USD→X`. The ticker, the panel and the table therefore always agree (AC-69.08, AC-70.05). |
| Ticker + panel (US-69) | `MarketTicker`, `ExchangeRatePanel` | USD/VND, JPY/VND, EUR/VND and EUR/JPY on every page (`TICKER_PAIRS`; the EUR pairs were added 2026-12-01). Pairs are BASE/QUOTE in market convention: QUOTE per 1 BASE. On a phone the strip scrolls sideways. The 為替レート panel sits on the top, category and article pages and has a 「一覧を見る」 link to the table. The source line reads 「為替：Frankfurter（参考中値）12月1日」. The sample stock indicators were removed (ASM-14). |
| Comparison table (US-70) | `src/app/markets/fx/page.tsx`, listed in `sitemap.xml` | A 4 × 4 cross table in JPY, USD, EUR, VND order. A row is 1 unit of that currency; a column is the amount in that currency. Each cell shows the value and its day-over-day %. The page explains how to read the table and says these are reference mid rates, not bank buying / selling rates. On narrow screens the table scrolls sideways with the currency column fixed. |
| Config | `FX_API_BASE_URL`, `FX_REFRESH_MINUTES`, `FX_TIMEOUT_SECONDS` | Defaults suit production. The base URL only changes for a self-hosted Frankfurter. |

## Behaviours decided in the implementation

- **Number format (AC-70.02):**
  - values ≥ 1,000: no decimals (`25,881`);
  - ≥ 100: 2 decimals (`162.06`);
  - ≥ 1: 4 decimals (`1.0916`);
  - below 1: 4 significant digits (`0.006262`, `0.00003864`).
  - The ticker uses the same rule.
- **Change:** measured against the previous date in Frankfurter's daily series, which also has weekend dates. It is rounded to 0.01 %. A change that rounds to 0.00 %, or a missing previous rate, is shown neutral (grey).
  - Ticker: % only.
  - Panel: absolute and %, e.g. `+15 (+0.06%)`.
  - Table: % only.
- **Validation:** a row counts only if it has base USD, one of the requested quotes, a `YYYY-MM-DD` date and a finite positive rate. Anything else keeps the stored set and fails the job: HTTP error, timeout, non-JSON, or no date with all three currencies. The runner then audits `system.job_failed`, once per interval.
- **Before the first success:** the ticker strip and the panel are omitted. The table page shows 「為替レートを取得できていません。…」. Sample figures are never shown (AC-69.06, AC-70.07).
- **Changed with US-70:** US-69 originally fetched USD/VND and JPY/VND directly, two requests. It now uses the single USD-based set. Rows of the old layout are deleted on the next run.

## Tests

- **Unit** (`src/server/fx/exchange-rates.test.ts`, 19 tests, Frankfurter stubbed):
  - one request and a consistent stored set;
  - the latest *complete* date is used;
  - throttling at 59 and 60 minutes;
  - seven failure kinds that keep the old set and are not retried within the interval;
  - the empty state;
  - old rows removed;
  - ticker values, change and neutral cases, the source line;
  - the full 4 × 4 matrix, decimals at the boundaries, per-cell change, and table = ticker.
- **Real API:** `npm run jobs:once` stored USD→JPY 159.70, USD→EUR 0.91612 and USD→VND 25,881 for 2026-12-01.
- **Browser** (`npm run e2e -- fx`, 4 scenarios):
  - live figures and no stock indicators on the top page;
  - no browser request to Frankfurter;
  - `/markets/fx`: reached from the panel link, 4 rows in order, empty diagonal, USD→VND and JPY→VND equal to the ticker, reading guide and disclaimer present, listed in the sitemap;
  - same figures on a category page and an article page.
- **CI:** runs `npm run jobs:once` before the browser suites.
- **Totals:** 729 unit tests and all 9 e2e suites pass; typecheck, lint and build are clean.

## Decisions (2026-12-01)

- **ASM-14:** the stock indicators (VN-Index, HNX-Index, VN30, 日経平均, FPT) are **hidden** for now, and their sample figures were removed from `src/lib/news-data.ts`. Showing them again needs a real source and an adapter like this one.
- **ASM-15:** Frankfurter's blended central-bank mid rate is accepted as a reference figure (参考中値).
- **US-70:** a cross table on its own page; currencies JPY, USD, EUR, VND.

## Note

- Frankfurter has no SLA. If it is down for days, the date in the source line shows how old the figures are.
- Adding a currency is one entry in `FX_CURRENCIES` (and its name in `CURRENCY_NAMES`), provided Frankfurter v2 covers it.

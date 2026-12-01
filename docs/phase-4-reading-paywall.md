# Phase 4 — Reading & paywall: status

Scope from `vietnam-today-news-implementation-plan-en.md` §6: US-40, US-41, US-47, US-42, US-43 (46 AC).

## What exists

| Area | Server (services, tested) | UI |
|---|---|---|
| Reading rights (US-41, US-47) | `readingRight` in `src/server/reading/reading.ts` — editorial roles, plan in effect, expired / cancelled plan vs **original** publish date, unlock window; computed from the DB on every request | — |
| Preview engine (US-40) | `src/server/content/preview.ts` — grapheme count without whitespace / markup, `min(⌊total/3⌋, 300)`, back to the last 。！？, else exact cut + `…`, later images / tables dropped, re-sanitized | — |
| Article page | `getArticlePage` — `published` only, otherwise 404; body read only for that request; the reader receives either the full HTML or the preview | `/articles/[slug]` (DB-backed), paywall with CTA per reader, 会員限定 / 「期間限定で無料公開中」 |
| Lists (US-42) | `listPublished`, `categoryTopics`, `listCategoriesWithArticles` — metadata only, newest original publish first, badge from open unlock windows | `/` and `/category/[slug]` (DB-backed, sub-topic chips and pagination as links) |
| Reading tools (US-43) | `setSaved`, `listSaved` — table `saved_articles` | save button (anonymous → `/login`), share copies `/articles/{slug}`, font size 標準 / 大, `/account/saved` |
| Demo content | `npm run db:seed:demo` — publishes 16 sample articles built from the mock screens (development only) | — |

The old mock article page, mock category page and their mock-only components were removed. Market figures and the access ranking on the home page are still mock data; the ranking becomes real in Phase 5 (US-45).

## Agreed behaviours

| AC | Decision |
|---|---|
| AC-40.09 | Sentence ends are 。！？ only (ASCII "." also appears in numbers such as 7.1%). The search covers the whole preview, across paragraphs. |
| AC-40.10 | `…` is added after exactly N characters; it is not counted in N. |
| AC-40.06 | A 1-character article has limit 0: the body part of the preview is empty and the paywall is shown. |
| AC-40.13 / AC-47.07 | Paywall variants: anonymous → "電子版を購読する" + "ログイン" (`/login?next=…`, `/subscribe`); member without a plan or with a pending request → subscribe only; member whose paid period ended → "プランを更新する" with renewal text. |
| AC-47.02 | "Original publish date ≤ expiry date" compares JST calendar dates, so anything published on the expiry day is included. |
| AC-47.06 | The plan row keeps only the latest cycle; its expiry date is the latest expiry. |
| AC-41.06 / AC-47.08 | A cancelled plan's paid period ends on the cancellation date — **ASM-03, confirmed 2026-12-01**. |
| AC-43.02 | Every signed-in account (any plan state, editorial roles too) may save — **ASM-04, confirmed 2026-12-01**. Anonymous calls get 401. Only published articles can be saved. |
| AC-43.04 | Share copies the canonical `/articles/{slug}` URL, not the current address with its query. |
| Category page | 10 per page; on page 1 without a topic filter the newest article is featured and not repeated below. Sub-topics are the topics used by published articles of the category. |

## Acceptance-criteria coverage

✅ automated (`reading.test.ts`, `preview.test.ts`) · 🌐 browser smoke run against the running server · ⏳ Phase 5

| Story | Status |
|---|---|
| US-40 | ✅ 40.01–40.12, 40.14 · 🌐 40.11 (locked sentence absent from the raw HTML **and** the RSC payload for anonymous and a Googlebot user agent), 40.13 (paywall links) |
| US-41 | ✅ 41.01–41.07 · 🌐 41.01/02 (full text, no paywall for an active plan) |
| US-47 | ✅ 47.01–47.08 · 🌐 47.07 (renewal CTA) · ⏳ 47.09 content search (US-48, Phase 5) |
| US-42 | ✅ 42.01–42.08 · 🌐 home and category lists, badges, topic filter |
| US-43 | ✅ 43.01–43.03, 43.07, 43.08 · 🌐 43.01 (redirect to login), 43.02, 43.05/06 (font size) · 43.04 share: copies the canonical URL (clipboard not asserted headless) |

Earlier phases closed by this one: AC-20.02, AC-22.08, AC-31.05, AC-33.02/04, AC-34.03/04, AC-36.04, AC-37.09/10/16/17 (reader side), AC-02.04, AC-06.06.

## Left for Phase 5

- `Cache-Control: private, no-store` on full responses and shared-cache rules (US-52). Article pages are currently rendered per request and sent with `no-store`.
- JSON-LD / OG / sitemaps (US-44), ranking (US-45), title and content search (US-46 / US-48).

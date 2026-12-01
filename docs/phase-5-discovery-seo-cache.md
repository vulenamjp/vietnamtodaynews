# Phase 5 — Discovery, SEO & cache: status

Scope from `vietnam-today-news-implementation-plan-en.md` §6: US-44, US-45, US-46, US-48, US-52 (45 AC).

## What exists

| Area | Server (services, tested) | UI / routes |
|---|---|---|
| Title search (US-46) | `searchTitles` in `src/server/search/search.ts` — published titles, substring match (Japanese without spaces), category + date filters, newest first, paginated, metadata only | `/search` (header search icon) |
| Content search (US-48) | `searchContent` — FTS5 `trigram` index (`articles_fts`, migration 0010), relevance (BM25) or newest, highlighted excerpts; 403 + audit for anyone without a plan in effect or an editorial role | "本文" option on `/search`, shown only to those allowed |
| Index lifecycle | `src/server/search/index-events.ts` — publish / republish / revision / scheduled publish **queue** the article in the same transaction; `processIndexQueue` reads the body and indexes it right after the action and on every job tick; unpublish / delete / owner deletion **remove** it in the same transaction | — |
| Access ranking (US-45) | `src/server/ranking/ranking.ts` — `article_views` (unique per article × visitor × hour), editorial roles and known bots skipped, 24 h and 7-day windows, top 4, per category | home page and category pages (`AccessRanking`, now real data) |
| SEO (US-44) | `src/server/seo/article-seo.ts` — `NewsArticle` JSON-LD without `articleBody`, `isAccessibleForFree` / `hasPart` (`.article-paywall`), meta description from the sapo, Open Graph, Twitter card, canonical | article `<head>` and JSON-LD; `/sitemap.xml`, `/news-sitemap.xml`, `/robots.txt` |
| Cache (US-52) | Every reader page is rendered per request; production sends `private, no-cache, no-store, max-age=0, must-revalidate` (verified with `next start`) | — |

## Agreed behaviours

| AC | Decision |
|---|---|
| AC-45.01/02 | "1 view per hour" uses fixed clock-hour buckets (`RANKING_VIEW_WINDOW_MINUTES`, 60). Two opens in the same clock hour count once; opens more than an hour apart always count twice. |
| Visitor identity | Signed-in: the user id. Anonymous: a hash of IP + user agent. No tracking cookie. |
| AC-45.04 | Known bots = user agents matching a list of crawlers, link previewers, monitors and HTTP libraries; an empty user agent counts as a bot. Headless browsers are not treated as bots. |
| AC-45.08 | The ranking is computed from the views table on every read, so it is always current (the 10-minute limit is met by construction) and unpublished / deleted articles disappear immediately. |
| AC-46 | Title search matches a case-insensitive substring of the title. Results show title, sapo, category, date and cover — never a body excerpt. |
| AC-48 | Keywords of 3+ characters use the trigram index; 1–2 character keywords fall back to a substring scan of the index (always newest first). Excerpts are 40 characters before / 80 after the first match, HTML-escaped, every match in `<mark>`. Anonymous callers also get 403 (not 401) for content search, as the story requires. |
| AC-48.08 | Indexing happens right after publish (same request) with the job runner as a fallback; a revision publish replaces the old text. |
| AC-44.03/04 | `isAccessibleForFree` depends only on the unlock window, never on the reader; the JSON-LD is the same for crawlers and people. |
| AC-44.07 | Sitemaps are built from the DB on every request, so every lifecycle event is reflected at once. The news sitemap lists articles of the last 2 days. |
| AC-52.03/04 | **No shared caching of reader pages at all** in this release (stricter than "the preview may be cached"). This makes AC-52.04–08 hold by construction: there is no cached copy to purge after publish, unpublish, delete or the end of an unlock window. Shared caching of anonymous previews (with a separate cache key) can be added later as an optimisation. |

## Acceptance-criteria coverage

✅ automated (`src/server/search/discovery.test.ts`) · 🌐 browser smoke run against the running server

| Story | Status |
|---|---|
| US-44 | ✅ 44.01–44.07, 44.09 · 🌐 JSON-LD on the page (no body, `hasPart` target present), canonical, OG / Twitter, sitemaps · 44.08 crawler = anonymous (🌐 in Phase 4: Googlebot user agent gets the preview) |
| US-45 | ✅ 45.01–45.07, 45.09 · ✅ 45.08 by construction · 🌐 a reader's view appears in the home ranking |
| US-46 | ✅ 46.01–46.08 · 46.09 (opening a result follows reading rights) is the article page of Phase 4 · 🌐 anonymous title search |
| US-48 | ✅ 48.01, 48.03–48.10 · 🌐 48.02 (no content option for anonymous), 48.05 (highlighted excerpt for a premium member) |
| US-52 | 🌐 52.01/52.02 (`private, no-store` in production) · 52.03–52.08 by the no-shared-cache decision above |

Also closed: AC-47.09 (expired member: content search 403, title search 200), AC-33.03 / AC-34.05–06 (ranking, search and sitemap follow publish / unpublish).

# Phase 3 — Review & publishing: status

Scope from `vietnam-today-news-implementation-plan-en.md` §6: US-30, US-31, US-32, US-33, US-34, US-36, US-37 (81 AC).

## What exists

| Area | Server (services, tested) | UI |
|---|---|---|
| Review queue (US-30) | `listReviewQueue` in `src/server/articles/publishing.ts` — in_review articles + rev_in_review revisions, oldest submission first, category / author filters | `/review` |
| Editorial preview (US-31) | `getReviewView` — full body, anonymous preview (`src/server/content/preview.ts`), block diff of a revision (`src/server/content/diff.ts`) | `/review/[id]`: full / non-member view, PC / phone width, revision diff; nonce CSP from `src/proxy.ts` |
| Approve / reject (US-32) | `approveArticle`, `rejectArticle`, `approveRevision`, `rejectRevision` — reason mandatory | buttons and reason form on `/review/[id]` |
| Publish (US-33) | `publishArticle` (approved, or republish of unpublished), `publishRevision` — first publish locks the slug and sets `original_published_at` once | "今すぐ公開" / "再公開する" / "修正版を今すぐ公開" |
| Unpublish (US-34) | `unpublishArticle` — reason mandatory; open revision and unlock window kept | reason form |
| Scheduling (US-36) | `scheduleArticle` / `cancelSchedule`, `scheduleRevision` / `cancelRevisionSchedule`, job `scheduled-publish` (`runScheduledPublishing`) | JST date-time form, reschedule, cancel |
| Unlock window (US-37) | `setUnlockWindow`, `updateUnlockWindow`, `cancelUnlockWindow`, `isUnlockedNow` — table `unlock_windows` | 12 h / 24 h / custom end; state shown (in effect / not started / ended / not published) |
| Reader layout | — | `ArticleReaderView`, `ArticleHtml`, `Paywall`, `FreeForNowBadge` — reused by the article page in Phase 4 |
| Time | `src/lib/jst.ts` — display `YYYY年M月D日 HH:MM`, JST input parsing | — |

The job runner now ticks every `SCHEDULED_PUBLISH_MAX_DELAY_SECONDS / 2` (30 s by default), so a due schedule goes live within the 1-minute limit. Checked on the running server: an article scheduled for 21:20 JST was published at 21:20:27 by the reviewer who set the schedule.

## Agreed behaviours (were [ASSUMPTION] or open)

| AC | Decision |
|---|---|
| AC-30.03 | Ordered by the **latest** submission time (resubmission moves an item to the back). |
| AC-31.07 | The editorial preview is for reviewer / admin / system admin only; the owner reporter gets 403 (audited). Reporters still see their own article in the editor. |
| AC-31.06 | `/review` pages carry a nonce-based `Content-Security-Policy` (`script-src 'self' 'nonce-…' 'strict-dynamic'`): inline scripts and inline event handlers cannot run. Article HTML is also sanitized again before rendering. |
| AC-32.03, AC-34.01 | Empty or whitespace-only reasons are refused (400) and not audited. |
| AC-32.09, AC-33.07, AC-34.11 | Wrong state → 409. A scheduled article cannot be published early; cancel the schedule first. |
| Publish timestamps | `original_published_at` is set at the first publish and never changes (shown as the article date, used for expired-plan reading). `published_at` / `published_by` = the latest time the article was made visible. A revision publish changes only `updated_at`. |
| Revision publish | Only while the article itself is published. A scheduled revision of an unpublished article waits until the article is republished. |
| AC-36.02 | The scheduled time must be strictly later than now (now itself is refused). Input is JST wall-clock time with minute precision. |
| AC-36.06 | Publisher of a scheduled article = the reviewer who set (or last changed) the schedule, also when that account was locked or deleted since (ASM-02). |
| AC-36.11/12 | Each scheduled publish is one conditional update on (status, scheduled_at) inside a transaction: reruns and parallel runs publish once; a failed run changes nothing and the next tick retries (the runner audits `system.job_failed`). |
| AC-37.04/05 | Default start = publish time (published article) or scheduled time (scheduled article). In the scheduled case the whole window moves with the schedule, keeping its duration, until someone edits the start by hand. Start is entered with minute precision. |
| AC-37.11/12 | In effect while `start ≤ now < end` and the article is `published`. Evaluated on every request, so no job is needed to re-lock. |
| One window per article | At most one active window per article (setting again = edit). Windows can be set on published or scheduled articles; an existing window stays editable / cancellable after unpublish. |

## Acceptance-criteria coverage

✅ automated service test (`publishing.test.ts`, `preview.test.ts`) · 🌐 browser smoke run · ⏳ needs the reader surfaces built in Phase 4 / 5

| Story | Status |
|---|---|
| US-30 | ✅ 30.01–30.07 · 🌐 queue page |
| US-31 | ✅ 31.01, 31.02 (preview length worked examples), 31.04, 31.07 · 🌐 31.03 (PC / phone width), 31.06 (CSP header present, forms still work under it) · ⏳ 31.05 (reader URL returns 404) with the DB-backed article page |
| US-32 | ✅ 32.01–32.10 |
| US-33 | ✅ 33.01, 33.05–33.13 · ⏳ 33.02–33.04 (home / category / ranking / search / article page show it) in Phase 4–5 |
| US-34 | ✅ 34.01, 34.02, 34.09–34.12 · ⏳ 34.03–34.08 (404 for readers, removal from lists, ranking, search, sitemap, cache, signed-URL stop) — these are read-side rules: the reader pages and indexes must only ever select `status = 'published'`; built in Phase 4–5 |
| US-36 | ✅ 36.01–36.03, 36.05–36.15 · 🌐 36.05 on the running server · ⏳ 36.04 (invisible before the time) on reader surfaces |
| US-37 | ✅ 37.01–37.08, 37.11–37.17 at service level (`isUnlockedNow`) · 🌐 label switch in the preview · ⏳ 37.09/37.10/37.12 on the real article page, lists and cache (Phase 4–5) |

## Notes for Phase 4

- Article page: load by slug **and** `status = 'published'`, otherwise 404 (TRANS-19). Full body only if the reader has rights or `isUnlockedNow`; otherwise `buildPreview` — the locked part must never reach HTML, RSC payload or JSON-LD.
- Read the body through the content store only for those requests; do not read it at all for unpublished articles (AC-34.07).
- Reuse `ArticleReaderView` (`badge` = `"unlocked"` while `isUnlockedNow`).

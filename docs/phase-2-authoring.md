# Phase 2 — Authoring: status

Scope from `vietnam-today-news-implementation-plan-en.md` §6: US-20, US-21, US-22, US-23, US-24, US-25 (69 AC).

## What exists

| Area | Server (services, tested) | UI |
|---|---|---|
| Create / edit (US-20, US-21) | `src/server/articles/articles.ts` — metadata in DB, body via `writeBodyVersion` (new HTML file per save), slug rules, ownership | `/editor/articles/new`, `/editor/articles/[id]` (Tiptap editor, cover upload, live slug check) |
| Permissions | `src/server/articles/access.ts` — one definition for services and buttons | buttons shown / disabled with reason |
| Withdraw to draft | `withdrawToDraft` (in_review / approved / scheduled / unpublished → draft; a schedule is cancelled) | confirm dialog |
| Revisions of published articles | `createRevision`, `updateRevision`, `submitRevision`, `cancelRevision` — one open revision per article (partial unique index) | revision editor on the article page; live version untouched |
| Delete (US-22) | `deleteArticle` — reporter: own draft / unpublished only; admin: published articles are unpublished first | confirm dialog (AC-22.10); disabled button with the reason (AC-22.07) |
| Submit for review (US-23) | `submitForReview` — required title, category, body, cover image + alt; draft only | "保存して審査に提出" |
| My articles (US-24) | `listMyArticles` (owner is always the caller), `listAllArticles` (reviewer / admin) | `/editor` with status filter, rejection reason, revision status |
| Trash (US-25) | `listTrash`, `restoreArticle`, `purgeDeletedArticles` (job `article-purge`) | `/admin/trash` with purge date and restore |
| Public images (DEC-22) | `src/server/storage/media-store.ts`, `src/server/articles/media.ts` — type checked by magic bytes, content-hash keys | `POST /api/media` (upload), `GET /media/...` (public, immutable cache) |
| Reference data | migration `0004_seed_categories.sql` — the six navigation sections | — |

New tables: `article_revisions`, `content_versions` (every HTML version), `media_assets`, `article_images` (which article / revision uses which image).

## Agreed behaviours (were [ASSUMPTION] or open)

| AC | Decision |
|---|---|
| AC-20.11, AC-24.05 | Viewing an article you may not see → **404** (existence not revealed). Writing to it → 403 + audit. |
| AC-20.12 | A draft needs only a title and a slug. Missing fields are only checked at submission. |
| Slug (revised 2026-11-30) | URL = `/articles/{category}-{words}-{publicId}`, e.g. `/articles/economy-land-law-housing-k3x9q2ab`. The author types only the words part (lower-case `a-z0-9` and hyphens, 3–80 characters; generated from a Latin / Vietnamese title when empty, manual for Japanese-only titles). `publicId` = 8 random `[a-z0-9]` characters assigned at creation. Before the first publish the slug follows the current category and words; from the first publish it is frozen (DEC-20), even if a revision changes the category. Because of the id, two articles may use the same words: AC-20.08/09 (duplicate-slug error) no longer apply — URLs are unique by construction. |
| AC-21.05, AC-22.04/05/11 | Editing or deleting an article in the wrong state → **409** ("withdraw to draft first"). |
| Unpublished articles | Can be withdrawn to draft (TRANS-14) like in_review / approved / scheduled. |
| AC-21.12 | A revision can be cancelled only in `rev_draft`. |
| AC-21.13 | Saving the same body again does not create a new version; any change does. |
| AC-23.04 | Whitespace-only bodies (including `&nbsp;`) count as empty. |
| AC-24.07 | The list API ignores any owner parameter; the owner is always the caller. |
| AC-25.07 | Purge happens once **more than** 30 days have passed (`now > purge_after`). Exactly 30 days is still restorable. The trash shows the date of deletion + 30 days. |
| AC-25.10 | Purge actor = `system:article-purge`. |
| Images | JPEG / PNG / WebP / GIF, ≤ `MEDIA_MAX_BYTES` (5 MB). Identical files share one object. An image is deleted at purge only if no other article or revision references it. Uploads that are never used by any article are not cleaned up yet. |
| Reading time | If left empty: visible characters ÷ 500 per minute, rounded up. |
| Deleting an article with an open revision | The revision is closed (cancelled). |

## Acceptance-criteria coverage

✅ automated service test (`src/server/articles/articles.test.ts`) · 🌐 checked in the browser (CDP smoke run) · ⏳ completes in a later phase

| Story | Status |
|---|---|
| US-20 | ✅ 20.01–20.04, 20.06–20.12 · ✅ 20.05 by construction (no 会員限定 control exists) · 🌐 create with body and cover, live duplicate-slug message, 404 for another reporter · ⏳ "not on home / category / ranking / search" (20.02) is checked once those read from the DB (Phase 4/5) |
| US-21 | ✅ 21.01–21.15 |
| US-22 | ✅ 22.01–22.09, 22.11, 22.12 · 🌐 22.07 disabled button with reason, 22.10 cancel keeps / confirm deletes · ⏳ 22.08 "URL returns 404" needs the DB-backed article page (Phase 4) |
| US-23 | ✅ 23.01–23.08, 23.10–23.13 · ⏳ 23.09 (reporter cannot publish) is enforced when the publish API exists (Phase 3) |
| US-24 | ✅ 24.01–24.04, 24.06, 24.07 · ✅ 24.05 (no edit for another reporter's article; 404 on drafts) |
| US-25 | ✅ 25.01–25.10 (29 / 30 / 31-day boundaries, all HTML versions removed, orphan vs shared image) · 🌐 trash screen and restore |

## Notes for Phase 3

- `lastRejectionReason` (article and revision) is already shown in the editor; the reject action fills it.
- `scheduledAt` is cleared on withdraw; the scheduler must treat a missing `scheduledAt` as "no schedule".
- Publishing must set `slugLocked = true` and `originalPublishedAt` (only once), and close the revision with `closeReason = "published"`.

# Phase 7 — Part 4 P2 stories: status

Scope: the P2 stories of `vietnam-today-news-user-stories-part4-additions-en.md`. These are US-61, US-65, US-66, US-67 and US-68 (35 ACs). They were implemented on 2026-11-30 using assumptions ASM-07, ASM-09, ASM-12 and ASM-13 **as drafted**. They were confirmed as drafted on 2026-12-01. With this phase, every story in Parts 1–4 is implemented.

## What exists

| Story | Server (services, tested) | UI / routes |
|---|---|---|
| US-61 Sub-topics | `src/server/categories/topics.ts`: list with usage counts, create, rename, merge, reorder, hide / show, delete. `checkArticleTopic` enforces the list when an article is saved. Migration 0013 adds the `topics` table; 0014 turns the free-text topics already in use into the managed list. | `/admin/categories/[id]` ("サブトピックを管理" link on each category). In the editor, the sub-topic field is now a select that follows the chosen category. |
| US-65 Comments | `src/server/comments/comments.ts`: `getCommentsSection`, `postComment`, `deleteOwnComment`, `reportComment`. Migration 0016 adds `comments`, `comment_reports` and `articles.comments_closed`. | Comment block under every article (`#comments`) |
| US-66 Moderation | Same file: `listModerationQueue`, `hideComment`, `restoreComment`, `deleteComment`, `setCommentsClosed`. | `/review/comments` (new "コメント管理" tab for reviewer / admin / system admin). Moderators also get inline controls on the article page. |
| US-67 Daily digest | `src/server/digest/digest.ts`: subscription, signed unsubscribe link, `sendDailyDigest` (job `daily-digest`). Migration 0015 adds `digest_subscriptions`, `digest_deliveries` and `email_outbox.headers`. | "ニュースレター" section on `/account`. `/digest/unsubscribe` (button, no sign-in). `POST /api/digest/unsubscribe` (RFC 8058 one-click). |
| US-68 Public API | `src/server/api/public-articles.ts` and the generic limiter in `src/server/rate-limit.ts` | `GET /api/v1/articles` and `GET /api/v1/articles/{slug}`. Write methods return 405; CORS is open. |

## Agreed behaviours

| AC | Decision |
|---|---|
| AC-61.01 | Topic names are 1–30 characters and unique within a category; the same name may exist in another category. A new topic goes last. |
| AC-61.02 (ASM-07) | Free text is refused. A topic must be a **visible** topic of the article's category. The value an article already has may be kept even after it is hidden, and also while a draft temporarily has no category. |
| AC-61.03/04 | Merge and rename rewrite `articles.topic` and `article_revisions.topic` in the category, drafts included. The audit note records "old→new (n articles)". Merge confirms in a dialog and deletes the source topic. |
| AC-61.05 | A topic used by any article or revision cannot be deleted (409); it can only be hidden. The category filter chips come from published articles, so a hidden topic's chip stays while articles use it. |
| Existing data | Migration 0014 created the list from the topics already in use. The demo seed adds its topics before its articles. |
| AC-65.01/02 (ASM-09) | Posting is open to editorial roles and members whose plan is **in effect**. An expired or cancelled plan cannot post, even on an article it can still read. |
| AC-65.03 (ASM-09) | Comment texts are sent only to readers with full rights to the article, which includes everyone during an unlock window. Everyone else gets the count only; the texts are absent from the HTML and RSC payload (checked in the browser). |
| AC-65.04 | Plain text, rendered escaped with line breaks kept; URLs are not linkified. |
| AC-65.05 | Limits are 1–1,000 characters (graphemes) and 5 comments per 10 minutes per account, counted from stored comments. The 6th gets 429. |
| AC-65.06 / AC-66.03 | Deleting by the author or a moderator removes the row. The audit log keeps a 40-character excerpt and the reason. |
| AC-65.07 | A reader can report only comments they can see. One report per reader per comment; a duplicate answers "already reported". |
| AC-66.01 | The queue lists reported or hidden comments, ordered by the first report (or by when it was hidden). |
| AC-66.02 | Hiding needs a reason. "Restore" (公開に戻す) also clears the reports. On a visible reported comment the same action means "no problem" (問題なし). |
| AC-66.04 | Closing needs a reason; reopening does not. While closed, posting returns 409 and existing comments stay visible. |
| AC-67.01 (ASM-12) | Any signed-in account with a verified email can subscribe from `/account`; an unverified account is refused with guidance. |
| AC-67.02 | The job runs every 30 s and sends at or after 07:00 JST (`DIGEST_SEND_HOUR_JST`). `digest_deliveries` allows one mail per account per JST day. A failed send is audited and retried on the next tick. |
| AC-67.03 | The digest lists articles first published in the 24 h before 07:00 that day, newest first, up to 20 (`DIGEST_MAX_ITEMS`). Each item has a category label, title, sapo and link; the body is never read. |
| AC-67.04 | The unsubscribe link is an HMAC of the account id (no expiry). The page asks for **one button press** rather than unsubscribing on GET, so mail scanners that open links change nothing. Mail clients use the `List-Unsubscribe` / `List-Unsubscribe-Post` one-click POST. This is stricter than the AC's "opened → unsubscribed"; **confirmed by the product owner on 2026-12-01**. |
| AC-67.05/06 | No mail is sent when nothing was published, and none to locked, deleted or unverified accounts. Deleting an account removes its subscription (AC-64.05). |
| AC-68.01/02 (ASM-13) | Page size is 20 by default, maximum 50. Filters are `category` (slug) and `q` (title substring, same rule as US-46). Each item has slug, url, title, sapo, category, topic, publishedAt, updatedAt, coverImage (absolute URL) and isAccessibleForFree. |
| AC-68.05 | 60 requests per minute per IP across both endpoints (`PUBLIC_API_RATE_PER_MINUTE`). The 61st gets 429 with `Retry-After`. |
| AC-68.06 | `Cache-Control: public, max-age=60`, also on 404. 429 and errors use `no-store`. |

## Acceptance-criteria coverage

✅ automated · 🌐 browser smoke run against the dev server · 🔧 `curl` against the dev server

| Story | Status |
|---|---|
| US-61 | ✅ 61.01–61.06 (`src/server/categories/topics.test.ts`) · 🌐 admin adds a topic; the reporter's editor offers it in a select that is disabled until a category is chosen |
| US-65 | ✅ 65.01–65.08 (`src/server/comments/comments.test.ts`) · 🌐 member posts; the markup shows as text, the URL is not a link, the form resets; anonymous HTML has no comment text |
| US-66 | ✅ 66.01–66.06 · 🌐 a reader reports → the comment appears in the queue → the reviewer hides it with a reason → members no longer see it; a reporter gets "access denied" |
| US-67 | ✅ 67.01–67.06 (`src/server/digest/digest.test.ts`) · 🌐 switching on / off from `/account`; a forged unsubscribe link is refused |
| US-68 | ✅ 68.01–68.05 (`src/server/api/public-articles.test.ts`) · 🔧 200 with `public, max-age=60` and no body field, 404, 405 for POST, 429 with `Retry-After` after 60 requests |

Totals after this phase: 420 tests pass; `tsc`, `eslint` and `next build` are clean.

## Open points

- (Done 2026-12-01) ASM-07, ASM-09, ASM-12 and ASM-13 confirmed as drafted. The stricter unsubscribe-by-button behaviour (AC-67.04) was confirmed the same day.
- The digest and every other mail still go only to the dev outbox until a mail provider is chosen (D-P3).
- ~~The public API takes the client IP from `X-Forwarded-For`, which is trusted blindly.~~ Fixed in Phase 8 (`docs/phase-8-hardening.md`): the IP is read from the right, behind `TRUSTED_PROXY_HOPS`.

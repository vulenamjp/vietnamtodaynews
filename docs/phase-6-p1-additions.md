# Phase 6 — Part 4 P1 stories: status

Scope: the P1 stories of `vietnam-today-news-user-stories-part4-additions-en.md`, which are US-60, US-62, US-63 and US-64 (29 ACs). They were implemented on 2026-11-30 with assumptions ASM-05, ASM-06, ASM-08, ASM-10 and ASM-11 **as drafted**. The product owner confirmed them as drafted on 2026-12-01.

## What exists

| Story | Server (services, tested) | UI / routes |
|---|---|---|
| US-60 Manage categories | `src/server/categories/categories.ts` provides list (with article counts), create, rename / change slug, move up / down, hide / show, and delete. Admin roles only (PERM-24); every change is audited (`category.*`). Migration 0011 adds `position`, `hidden` and `updated_at`; 0012 sets the original order. | `/admin/categories` (new "カテゴリ" admin tab). The header and mobile navigation now come from the DB (`listVisibleCategories`). The editor's category select shows only visible categories, plus the article's current category. |
| US-62 Plan expiry reminder email | `src/server/plans/notifications.ts`, run by the job runner on every tick (`plan-notifications`). Sent mails are recorded in `plan_notifications` (one per member × kind × expiry date). | Mails `planReminder` and `planExpired` in `src/server/mail/templates.ts` |
| US-63 Change my email | `requestEmailChange` / `confirmEmailChange` in `src/server/accounts/self-service.ts`. Uses an email link with purpose `change_email`; the new address is stored in `email_tokens.payload`. | Form on `/account` and confirm page `/account/email/confirm` (a POST button, so link scanners cannot use the token) |
| US-64 Delete my own account | `deleteOwnAccount` reuses `softDeleteAccount` (extracted from admin deletion, US-17). | `/account/delete` (warning, password, checkbox) and `/account/deleted` |

## Agreed behaviours

| AC | Decision |
|---|---|
| AC-60.01 | Slug rules: `a-z0-9` with single hyphens, 2–40 characters, unique. A new category goes last in the order. |
| AC-60.04 (ASM-05) | A slug can change only while no article in the category has a locked slug, i.e. none was ever published. Never-published articles in the category get the new slug at once. |
| AC-60.06 (ASM-06) | A hidden category returns 404 for `/category/{slug}` and drops out of the navigation and the editor select. Its articles stay readable at their own URLs. |
| AC-60.07 | Articles in **any** status, including drafts and trash, block deletion (409 `category_in_use`). The admin page explains this and suggests hiding instead. |
| AC-62.01–03 | A reminder is sent once per plan period when `RENEWAL_REMINDER_DAYS` (7) or fewer days are left. A renewal gives a new expiry date, so it gets its own reminder (AC-62.04). |
| AC-62.05 (ASM-10) | One "plan expired" mail is sent for plans that ended in the last 3 days. The 3-day catch-up window stops the first run from mailing every member whose plan ended long ago. |
| AC-62.06 | Mails go only to active, non-deleted members. Cancelled plans get nothing. |
| AC-62.08 | A plan is recorded as notified only after the mail is sent. A failed send is audited as `notification.failed` and retried on the next tick (30 s). |
| AC-63.02/04 | The answer is the same whether the new address is free or taken; a taken address is sent nothing. The confirmation link is valid for 24 h and works once. The address is checked again when the link is used. |
| AC-63.03 (ASM-11) | The old address gets a notice that shows the new address masked (`ne*****@…`) and a support contact (`SUPPORT_EMAIL`). The notice has no undo link. The audit action is `account.email_changed` (the story text says `account.update`); the note records the old and new addresses. |
| AC-63.06 | Confirming ends every other session of the account. The confirming browser's session is kept if it belongs to the same user. The confirm page works without being signed in. |
| AC-64.01 | Confirmation is a checkbox plus the password. The deletion is the same soft delete as US-17: the email is freed, all sessions end, a pending plan request is withdrawn, and saved articles are removed. The audit action is `account.self_delete`, with the member as actor. |
| AC-64.03 (ASM-08) | A member with a plan in effect sees a "no refund" warning showing the end date, and can still delete. The audit note records that the remaining paid period was forfeited. |
| AC-64.05 | The digest unsubscribe step does not apply yet because the digest (US-67) does not exist. |
| AC-64.06 | Editorial roles get 403 + audit. `/account/delete` explains that an admin deletes editorial accounts. |

## Acceptance-criteria coverage

✅ automated · 🌐 browser smoke run against the dev server

| Story | Status |
|---|---|
| US-60 | ✅ 60.01–60.09 (`src/server/categories/categories.test.ts`) · 🌐 create → shown in nav → page 200 → move up → hide (gone from nav, page 404) → delete through the dialog; a reporter sees "access denied" |
| US-62 | ✅ 62.01–62.08 (`src/server/plans/notifications.test.ts`) · live: the dev server's job sent the reminder to `member_expiring` once, and a second run sent 0 |
| US-63 | ✅ 63.01–63.06 (`src/server/accounts/self-service.test.ts`) · 🌐 wrong password refused → link to the new mailbox → confirm → old address fails, new address signs in |
| US-64 | ✅ 64.01–64.06 · 🌐 missing confirmation refused → deletion → farewell page → signed out → sign-in fails; a reporter gets the editorial notice |

Totals after this phase: 388 tests pass; `tsc`, `eslint` and `next build` are clean.

## Open points

- (Done 2026-12-01) ASM-05, ASM-06, ASM-08, ASM-10 and ASM-11 confirmed as drafted.
- Real mail delivery still depends on D-P3. Until then mails go to the dev outbox (`/dev/mailbox`).
- Set `SUPPORT_EMAIL` to the real support address before production.

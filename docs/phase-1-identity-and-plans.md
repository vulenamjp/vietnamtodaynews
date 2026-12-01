# Phase 1 — Identity, accounts & premium plans: status

Scope from `vietnam-today-news-implementation-plan-en.md` §6: US-01, 02, 03, 04, 05, 06, 10, 11, 12, 13, 16, 17 (126 AC), plus the parts of US-14/US-15 that needed sign-in (AC-14.10/11, AC-15.08/09).
ASM-01 and ASM-02 were confirmed on 2026-11-30 and are implemented as confirmed.

## What exists

| Area | Server (services, tested) | UI |
|---|---|---|
| Sign-in / sessions (US-01/02) | `src/server/auth/login.ts`, `sessions.ts` — DB sessions (only the token hash is stored), per-account lock, per-IP throttle | `/login` (returns to `?next=`), header account menu, logout |
| Registration (US-03) | `auth/registration.ts` — email verification link | `/register`, `/verify-email` |
| Passwords (US-04, AC-15.08) | `auth/password-flows.ts`, `auth/email-links.ts` — single-use, superseding links | `/forgot-password`, `/reset-password`, `/account/password` (forced on first login) |
| My plan (US-05/06) | `plans/plans.ts` — derived plan status, request, renewal reminder | `/account`, `/subscribe` (individual plan only, DEC-07), site-wide reminder banner |
| Account admin (US-10–13, US-17) | `accounts/accounts.ts`, `accounts/permissions.ts`, `accounts/editorial-effects.ts` | `/admin/users`, `/admin/users/new`, `/admin/users/[id]` |
| Plan admin (US-16) | `plans/plans.ts` — activate / renew / cancel / expiry job | `/admin/plans`, plan section of `/admin/users/[id]` |
| Audit log view (AC-14.10/11) | `audit/audit-view.ts` | `/admin/audit` (filter by actor, action, result, target; paginated; read-only) |
| Background jobs (D-A7) | `jobs/runner.ts`, started from `src/instrumentation.ts`; `npm run jobs:once` for cron | — |
| Mail (D-P3 open) | `mail/mailer.ts` — `OutboxMailer` stores mail in `email_outbox` | `/dev/mailbox` (development "test mailbox", 404 in production) |

Every write is authorized inside its service: refused calls return 403 (401 for anonymous) **and** write a `denied` audit record, whatever the UI shows. Server Actions are thin adapters.

## Agreed behaviours (were [ASSUMPTION] or open in the stories)

| AC | Decision |
|---|---|
| AC-01.05/08 | A successful sign-in and the end of a lock reset the failure counter. |
| AC-01.06 | Lock message names the wait time ("…15分ほど時間をおいてから…"). |
| AC-01.07 | Attempts during a lock are rejected and do not extend it. |
| AC-01.09 | Per-IP limit = `LOGIN_IP_MAX_FAILURES` (default 20) failures per `LOGIN_IP_WINDOW_MINUTES` (15); throttled attempts are audited as `auth.rate_limited`. |
| AC-01.12 | A locked account gets the "cannot be used" message whatever password is typed (so it reveals nothing about the password). |
| AC-01.15 | "5 in 15 minutes" = fixed window opening at the first failure. |
| Session without remember-me | Browser-session cookie; server-side lifetime `SESSION_HOURS` (default 12). |
| AC-02.01 | Logout returns to `/`. Unauthenticated API code: 401 (PERM-04 convention). |
| AC-03.06 | Duplicate registration: the registrant sees the normal message; the existing owner receives a "someone tried to register" mail with login / forgot-password links. |
| AC-03.08 | A signed-in user cannot register (page shows a notice; the service returns 409). |
| Unverified accounts | Can sign in; cannot request a plan (AC-03.02). Verification link lifetime `EMAIL_VERIFY_LINK_HOURS` (24). |
| AC-04.06 | Only the newest reset link is valid. |
| AC-04.07 | A reset ends every session, including the one used for it. |
| AC-04.09 | A password change keeps the current session and ends the others. |
| AC-04.11 | A reset never lifts an administrative lock (it does clear the temporary sign-in lock). |
| Password rule | Not in the stories: minimum `PASSWORD_MIN_LENGTH` (8), maximum 128. |
| AC-05.09 | `/account` always shows the caller's own plan; there is no URL to view someone else's. |
| Plan dates | JST calendar dates; a plan is in effect **up to and including** its expiry date; the reminder shows when 0–7 days remain. |
| AC-06.10 | A member whose plan is in effect cannot file a request (409); renewals are done by an admin. |
| AC-10.05–07 | Removing the last active system admin → **409** `last_system_admin` + a denied audit record. |
| AC-11.07 | No admin "set password" operation exists. Accounts created by an admin get a set-your-password link (`ACCOUNT_SETUP_LINK_HOURS`, 72 h) instead of a password. |
| AC-13.01 | Page size `USER_LIST_PAGE_SIZE` (20). |
| AC-13.04 | Plan-status filters return members only. |
| AC-13.06 | Case-insensitive substring search on email and display name. |
| AC-14.03/05 | Job actor = `system:<job>`; failed sign-in actor = `anonymous:<attempted email>`. |
| AC-14.10 | Filters: actor (substring), action, result, target (substring); 50 per page. |
| AC-16.04 | Month addition clamps to the month's last day (2026-01-31 + 1 month = 2026-02-28). |
| AC-16.10 | Re-activating a processed request → 409, no second success record. |
| AC-16.13 | Activation note is optional. |
| AC-17.09 | Deleted accounts are soft-deleted: email replaced by a tombstone (original kept in `deleted_email`), so ownership and audit history stay traceable and the address can be reused. |
| Deleted account's articles | Every article owned by a deleted account (not only reporters') goes to the holding table, published ones unpublished first (ASM-01). |

## Acceptance-criteria coverage

✅ automated service test (`src/server/**/*.test.ts`) · 🌐 checked in the browser (CDP smoke run) · ⏳ completes in a later phase

| Story | Status |
|---|---|
| US-01 | ✅ 01.01–01.15 (01.10/11 server lifetime; cookie persistence 🌐) |
| US-02 | ✅ 02.02, 02.06 · 🌐 02.01, 02.03 (old cookie replayed after logout → redirected to login) · ⏳ 02.04 needs the paywall (Phase 4) · 02.05: dynamic pages are sent with `no-store`; bfcache behaviour depends on the browser |
| US-03 | ✅ 03.01–03.10 · 🌐 register → mailbox → verify |
| US-04 | ✅ 04.01–04.12 |
| US-05 | ✅ 05.01–05.09 · 🌐 reminder banner, plan page |
| US-06 | ✅ 06.01–06.04, 06.07–06.11 · 🌐 request from `/subscribe` · ⏳ 06.06 (preview while pending) in Phase 4 |
| US-10 | ✅ 10.01, 10.03–10.08, 10.10, 10.11 · ⏳ 10.09 (every PERM group) completes as later phases add their operations |
| US-11 | ✅ 11.01–11.09 |
| US-12 | ✅ 12.01–12.10 · 🌐 read-only system admin view |
| US-13 | ✅ 13.01–13.10 |
| US-14 | ✅ 14.10, 14.11 (plus Phase 0 items) · 🌐 audit page |
| US-15 | 🌐 15.08, 15.09 (forced change, then normal access) |
| US-16 | ✅ 16.01–16.13 · 🌐 activation; expiry job verified on the running server |
| US-17 | ✅ 17.01–17.07, 17.09, 17.10 · ⏳ 17.08 (schedules keep running) needs scheduling (Phase 3) — nothing in lock/delete touches schedules |

Not done here on purpose: cache invalidation / sitemap removal when a deleted account's article is unpublished (Phase 3/5 wire those to the same events).

## Running it

```bash
npm run db:migrate
npm run db:seed:fixtures      # section-11 test actors with plan states
npm run dev                   # jobs start automatically (JOBS_DISABLED=true to turn off)
# mail: http://localhost:3000/dev/mailbox
```

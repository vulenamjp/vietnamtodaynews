# Phase 8 — Hardening: status

Scope: the parts of plan §6 "Phase 6 — Hardening & launch" that need no open decision. Done on 2026-12-01. Operating procedures are in `docs/runbook.md`.

## What exists

| Item | Where | Notes |
|---|---|---|
| Trusted client IP | `src/server/client-ip.ts`, config `CLIENT_IP_HEADER` / `TRUSTED_PROXY_HOPS` | `X-Forwarded-For` is now read from the right, skipping trusted proxies. Before, it was the left-most (client-written) entry, which let anyone bypass the login-per-IP and public-API limits. Values that are not IP addresses become `null`. |
| Security headers | `next.config.ts` | Site-wide CSP (object/base/form-action/frame-ancestors), XFO DENY, nosniff, Referrer-Policy, COOP, Permissions-Policy. HSTS in production. `X-Powered-By` removed. `/review` keeps its strict nonce CSP. |
| Production readiness check | `src/server/ops/readiness.ts`, `npm run check:prod` | Lists blockers and warnings for the environment. Exit 1 while any blocker is open. |
| Backup + restore check | `src/server/db/backup.ts`, `npm run db:backup`, `npm run db:verify-backup` | Online SQLite backup plus the content and media folders. Verifies integrity, row counts, and that every referenced body and image file exists. |
| PERM × role matrix | `src/server/permissions-matrix.test.ts` | 31 actions covering PERM-01…23 × 8 actors (sysadmin, admin, reviewer, owner reporter, other reporter, premium, free member, anonymous). An allowed call must succeed. A refused call must return 403 (401 for anonymous) **and** write an audit entry, or 404 where the spec hides existence (PERM-05). PERM-03 checks the locked text is in the page for exactly the right actors. |
| E2E in the repo | `e2e/harness.mjs`, `e2e/suites/*.mjs`, `e2e/run.mjs`, `npm run e2e` | The browser smoke suites (editor, review, reading, discovery, p1, p2 and the new hardening suite). They find the demo article and a cover image themselves and can run again on the same database. |
| CI | `.github/workflows/ci.yml`, `npm run verify` | `verify` job, then an E2E job on a fresh seeded database under `next dev`. **Not yet run on a CI service** (the project is not in a repository yet). |

## Legal pages (draft with placeholders)

| Route | Content |
|---|---|
| `/legal/terms` | 利用規約. Draft written from how the service works: bank transfer, admin activation, no auto-renewal, reading rights after expiry, comments and moderation, self-delete. |
| `/legal/privacy` | 個人情報保護方針. Lists exactly what the system stores: email, display name, hashed password, plan records, saved articles, comments, digest setting, IP/UA in sessions and the audit log, the single session cookie, and the hashed view-count identifier. |
| `/legal/tokushoho` | 特定商取引法に基づく表記. Prices come from the same data as `/subscribe`. |
| `/about` | 媒体概要 |

- **Where to fill in:** company facts and policy points live in `src/content/legal/company.ts`; the texts are in `documents.ts`.
- **How placeholders show:**
  - Facts still missing: `fill("…")` → ［要記入：…］.
  - Behaviour that needs a policy or legal decision: `confirm("…")` → ［要確認：…］. This covers refunds, minors, the liability cap and processors abroad.
  - Both are highlighted on the page.
- **While any marker is open:**
  - The page shows a 草案 banner and is `noindex`.
  - `check:prod` reports a `LEGAL` blocker (19 open items today).
- **Links:**
  - The footer now links all four pages; the full footer gained 特商法.
  - `/subscribe` links the terms and 特商法 before applying.
  - `/register` links the terms and privacy policy.
- **Consent at registration (checkbox):**
  - `/register` has a required, never pre-checked box 「利用規約と個人情報保護方針に同意します」 linking both pages. The button reads 「同意して登録する」.
  - `register()` refuses without it (`terms_not_accepted`, field error). The check runs before the duplicate-email branch, so the response still never reveals whether an address exists.
  - Consent is stored on the account (`users.terms_accepted_at`, `users.terms_version`, migration 0017) and in the `account.register` audit note (`accepted terms <version>`, with time and IP).
  - The version is `TERMS_VERSION` in `src/content/legal/company.ts`; change it whenever the terms or the privacy policy change.
- **Re-consent when `TERMS_VERSION` changes** (`src/server/auth/terms.ts`, `/terms/accept`):
  - **Who:** members whose `terms_version` is not the current one. This includes members with no record: accounts from before the checkbox and accounts created by an admin are asked once, which records their first consent. Editorial staff and deleted accounts are never asked.
  - **Gate:**
    - `requirePageUser` redirects member pages (`/account/*`, `/subscribe/confirm`, …) to `/terms/accept?next=…`, like the forced password change.
    - Exempt: `/account/delete` and `/account/deleted`, so a member who rejects the new terms can still leave, plus `/account/password`.
    - Public pages (home, articles) are not blocked, so paid reading continues; a site-wide banner links to the screen instead.
  - **Server:** `submitPlanRequest` refuses with `terms_outdated` (a new contract needs the current terms).
  - **Screen:**
    - It shows "改定" wording, the `TERMS_CHANGES` list (`src/content/legal/company.ts`; keep it in step with `TERMS_VERSION`) and a never-pre-checked box with links to both pages.
    - Without the box it is refused. With it, `users.terms_version` / `terms_accepted_at` are updated, the action is audited as `account.terms_accepted` with the note `old → new`, and the member returns to `next`.
    - A first-time member sees "同意" wording instead.
  - **Fixtures:** the test fixture members are stamped with the current version (re-running `npm run db:seed:fixtures` also updates existing rows), so suites are not gated.
  - **Deploy note:** at launch, every existing member without a record is asked once on their next visit to a member page.
  - **Tests:**
    - Unit (`terms.test.ts`): who is asked, accept and audit, idempotent, checkbox required, plan request gated.
    - Browser smoke against dev (scratch script that edits the dev database):
      - Gated: redirect, banner, the confirm screen.
      - Not gated: `/account/delete`; editorial staff.
      - Accepting: the box is required, then the member returns to the page and the banner is gone.
- **Not done:**
  - Legal review of every text.
  - (Done) The "法人契約" footer link was removed, since the corporate plan is out of scope (DEC-07).

## Final confirmation screen (最終確認画面, 特商法 第12条の6)

- **Flow:** `/subscribe` → 「お申し込み内容を確認する」 → `/subscribe/confirm?cycle=monthly|yearly` → 「上記の内容で申し込む（金額・銀行振込）」 → step 3 「お申し込みを受け付けました」 with the payment instructions.
  - The plan card no longer sends the request itself.
  - Revisiting the confirm URL while a request is pending shows step 3 again, never a second submit button.
- **On the same screen as the button:**
  - plan and period (分量)
  - total amount incl. tax
  - other costs (振込手数料)
  - payment method and deadline
  - start of service
  - auto-renewal (none)
  - withdrawal of the request
  - cancellation / refunds
- **Shared sources:**
  - The rows come from `orderConfirmationRows()` in `src/content/legal/documents.ts`, which the 特商法 page also uses.
  - Prices come from `src/lib/plan-pricing.ts`, the single source for the subscribe page, the confirm screen, the 特商法 page and the server check.
- **Server side:**
  - `requestPlanAction` refuses a request that does not carry the confirmation fields.
  - `submitPlanRequest` refuses a request whose `shownPriceYen` differs from the current price (`price_changed`), so nobody is bound to an amount they were not shown.
  - The audit note records `monthly; confirmed 3800 JPY` as evidence of what was confirmed.
- **申込みの撤回 (self-service withdrawal):**
  - Service `withdrawPlanRequest` in `src/server/plans/plans.ts`. It touches only the caller's own pending request; there is no request id to tamper with.
  - The request is set to `withdrawn` (processedBy = the member) and audited as `plan.request_withdrawn`.
  - If an admin activates the request at the same moment, the activation wins and the withdrawal is refused (`no_pending_request`).
  - UI: a two-step button 「お申し込みを取り消す」 →「取り消しを確定する」 on the completion screen, on `/subscribe` (pending state) and on `/account#plan`. It warns "if you have already paid, contact us instead of withdrawing".
  - After success the action redirects to `/subscribe?withdrawn=1` or `/account?withdrawn=1#plan`, which show 「お申し込みを取り消しました」. The member can apply again.
  - `policy.withdrawal` is now a statement of fact. One ［要確認］ remains: refunds when someone withdraws after paying but before activation.
- **Tests:**
  - Unit: stale price refused, confirmed amount audited, charged amounts equal the advertised prices.
  - Browser (`npm run e2e -- legal`): a new member registers and verifies, then:
    - the plan card has no submit button;
    - every required item is on the confirm screen;
    - stripped confirmation fields are refused, and so is an altered amount;
    - the real request succeeds and the completion step shows.
  - The browser scenario also withdraws the request from the completion screen, applies again, and withdraws from `/account`. Unit tests cover withdraw, re-apply, refusal after activation, nothing to withdraw, and anonymous callers.
  - Each run leaves one `e2e-confirm-*@example.test` member with no plan (both requests withdrawn) in the dev database.

## R2 adapter (D-P1, 2026-12-01)

- **Decision:** Cloudflare R2. The free tier has no egress charge. Setup steps are in `docs/runbook.md` §9.
- **Code:** `src/server/storage/s3.ts`.
  - `S3Bucket`: SigV4 signing via `aws4fetch` 1.0.20, the only new dependency.
  - `S3ContentStore`: the private bucket. `get` presigns a GET valid for `SIGNED_URL_TTL_SECONDS` and reads through it in-process; the URL is never returned.
  - `S3MediaStore`: the public bucket. Images use the same content-hash keys and the immutable cache header.
  - Selected by `CONTENT_STORE_DRIVER=s3` / `MEDIA_STORE_DRIVER=s3` in `src/server/storage/index.ts`. Business code is unchanged.
- **Config guards** (`src/server/config.ts`): with a driver set to `s3`, the app refuses to start when the endpoint, keys or bucket are missing, or when `MEDIA_BASE_URL` is not https. It also refuses the same bucket name for bodies and images.
- **`check:prod`:**
  - `CONTENT_STORE_DRIVER` clears with the s3 driver and an https endpoint.
  - It blocks a localhost endpoint.
  - It warns about an `r2.dev` image URL.
  - It warns while images are still `local`.
- **Scripts:**
  - `npm run check:storage` tests the real buckets: presigned read works; no signature and an altered expiry are refused; a public image is readable.
  - `npm run storage:upload-local` copies existing local files into the buckets.
  - `db:backup` / `db:verify-backup` check keys against the bucket instead of copying it.
- **Compatibility:** `/media/...` URLs saved before the switch still validate and are served by the /media route, which reads from the bucket. `next.config.ts` allows the `MEDIA_BASE_URL` host for `next/image`. `/dev-cdn` is off with the s3 driver.
- **Tests:**
  - Unit (`s3.test.ts`, 8 tests) against a fake S3 endpoint that recomputes every SigV4 signature and enforces `X-Amz-Expires`. It covers put/get/exists/delete, the 300-second presign, and refusal of an unsigned URL, a URL for another key, an extended expiry and an expired URL. It also checks error mapping and that response bodies are never echoed, plus media dedup, headers and URL parsing.
  - Readiness: 3 new tests. Backup: 1 new test.
  - The scripts were also run over HTTP against a local fake S3:
    - `check:storage`: 4 PASS, and a wrong secret gives a clear 403.
    - `storage:upload-local`: 27 bodies uploaded, then skipped on the re-run.
    - `db:backup`: 0 missing, checked in the bucket.
- **Not yet verified:** a real R2 account. The fake uses the same signing library as the client, so a library-level mismatch with R2 would only show up on the real bucket. Run `npm run check:storage` as soon as the token exists. `aws4fetch` is the client Cloudflare documents for R2.

## Defects found and fixed

- **Client IP spoofing** (above).
- **Anonymous save was refused without an audit entry** (AC-14.07), found by the matrix. `setSaved` / `listSaved` now record `auth.permission_denied` before the 401.

## Noted, not changed

- Content search by an anonymous caller returns 403, not the project's usual 401 for anonymous. PERM-02 asks for 403 for every refused caller, so this matches the spec. The matrix records it as such.
- The demo articles use mock image URLs on `lh3.googleusercontent.com`, which now return no valid image. The dev log shows "isn't a valid image" and covers render as alt text. This is demo data only.

## Verification

- 681 unit tests passed at the end of the hardening pass (420 before + 261 new: matrix 248, client IP 6, readiness 5, backup 2). After the legal, consent and withdrawal work: 698. `tsc`, `eslint` and `next build` are clean.
- `npm run e2e`: 33/33 scenarios passed after hardening; 40/40 after the legal suite was added. The reading suite passes twice in a row.
- `npm run db:backup` on the dev database: integrity ok, 20 articles, 0 missing bodies or images.
- `npm run check:prod` on the dev environment: 6 blockers (as expected), 2 warnings.

## Still open before launch

| Item | Needs |
|---|---|
| ~~D-P1 bucket + CDN adapter~~ | **Decided 2026-12-01: Cloudflare R2; adapter done** (see "R2 adapter" below). Verified on 2026-12-01 against real R2 buckets `vtn-dev-content` (private) and `vtn-dev-media` (public, r2.dev URL for now). `check:storage`: 5/5 PASS. `storage:upload-local`: 36 bodies and 2 images moved; the backup check found 0 missing. All 10 e2e suites pass with the dev server on R2. Still needed for production: separate buckets `vtn-content` / `vtn-media`, a custom image domain instead of r2.dev, and a production API token. |
| D-P2 production database | Decision. A blocker in `check:prod`. |
| ~~D-P3 mail provider~~ | **Decided 2026-12-01: Brevo; adapter done** (`src/server/mail/brevo.ts`, `delivery.ts`, runbook §10). Verified on 2026-12-01 against the real Brevo account: `check:mail` PASS and the mail was received. This used a temporary Gmail sender and needed the dev machine IP under Authorised IPs. Still needed: a domain, its authentication (SPF/DKIM/DMARC), `MAIL_FROM_ADDRESS=no-reply@<domain>`, and the production server IP under Authorised IPs. |
| D-P4 who activates plans | Decision (operations) |
| Legal pages: 利用規約, 個人情報保護方針, 特定商取引法に基づく表記, 媒体概要 | Draft pages exist. Still needed: company details in `src/content/legal/company.ts`, policy decisions on the ［要確認］ items, and legal review. (The consent checkbox, re-consent screen, final-confirmation screen and self-service withdrawal are done.) |
| ~~ASM-03/04 and ASM-05…13~~ | Confirmed by the product owner on 2026-12-01, as implemented. |
| Load check (home / article / search), UAT, go/no-go | A staging environment |

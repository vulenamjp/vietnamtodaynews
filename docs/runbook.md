# Operations runbook

Covers the single-node setup that exists today: Next.js, SQLite, the article
bodies and images (local folders in development, Cloudflare R2 in production, §9)
and the in-process job runner. Sections marked **(D-P1/2/3)**
change once those decisions are made.

## 1. Before a production deploy

1. `npm run verify`. This runs typecheck, lint, unit tests (including the PERM × role matrix) and the production build.
2. `npm run e2e` against a staging instance started with `next dev` (see §7).
3. `npm run check:prod` with the production environment loaded. It exits 1 while any **BLOCKER** remains. Today these are always open:
   - `CONTENT_STORE_DRIVER` (D-P1, decided: Cloudflare R2). Clears once the R2 settings of §9 are in place.
   - `DATABASE` (D-P2)
   - `MAIL_DRIVER` (D-P3, decided: Brevo). Clears once the Brevo settings of §10 are in place.

   The operator also has to set `APP_BASE_URL` (https), `SUPPORT_EMAIL` and `CONTENT_SIGNING_KEY`.
4. Legal pages (`/legal/terms`, `/legal/privacy`, `/legal/tokushoho`, `/about`) are drafts. Fill `src/content/legal/company.ts`, resolve every ［要確認］, and have the texts reviewed. `check:prod` shows the `LEGAL` blocker until no marker remains.

## 2. Reverse proxy and client IP

Rate limits (login per IP, public API) and the audit log use the client IP.

- **Always run behind a proxy or load balancer.** Next.js keeps an `X-Forwarded-For` header the client sends. Exposed directly, the app therefore lets a client pick its own IP and slip past per-IP limits.
- `CLIENT_IP_HEADER=x-forwarded-for` (default) together with `TRUSTED_PROXY_HOPS=N`:
  - The app takes the Nth address from the right.
  - Set N to the number of proxies that append to the header. One load balancer gives 1; a CDN in front of a load balancer gives 2.
- If the proxy *overwrites* a dedicated header, use that header instead, e.g. `CLIENT_IP_HEADER=cf-connecting-ip` or `x-real-ip`.
- Check: the `IP` column of `/admin/audit` must show real client addresses, not the proxy's.

## 3. Security headers

- `next.config.ts` sends these on every response:
  - CSP: `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`
  - `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `COOP`, `Permissions-Policy`
  - In production only: HSTS and `upgrade-insecure-requests`.
- `/review/*` also gets a strict nonce CSP (`src/proxy.ts`, AC-31.06).
- The site-wide CSP does not restrict `script-src`. A nonce would make every page dynamic and bypass the page cache (D-A8). Article HTML is sanitized on save instead.
- Do not add a CDN rule that strips these headers.

## 4. First start and seed

1. `npm run db:migrate`. The app also migrates on open.
2. Set `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`, then run `npm run db:seed`. This creates the first system admin.
3. **Remove `SEED_ADMIN_PASSWORD` from the environment afterwards**; `check:prod` warns while it is present.
4. The fixture and demo seeds refuse to run in production.

## 5. Signing key rotation (`CONTENT_SIGNING_KEY`)

The key signs two things:
- Content URLs. They live 5 minutes (`SIGNED_URL_TTL_SECONDS`) and stay on the server.
- Newsletter unsubscribe links, which never expire.

To rotate:
1. Generate a new key: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.
2. Put it in the secret manager and restart every instance.
3. Effect: content reads resume immediately.
4. Effect: unsubscribe links in digests sent before the rotation stop working ("リンクが正しくありません"). Readers can still unsubscribe from `/account` or from the next digest.
5. Rotate right after a digest run (07:00 JST) so the fewest old links are affected.

## 6. Background jobs

- The in-process runner (`src/instrumentation.ts`) ticks every 30 s. Each job is idempotent, so several instances, or a cron running `npm run jobs:once` alongside, are safe.
- Jobs:
  - `scheduled-publish`
  - `search-index`
  - `plan-expiry`
  - `daily-digest` (from 07:00 JST)
  - `plan-notifications`
  - `article-purge` (30-day holding table)
  - `exchange-rates` (US-69): calls Frankfurter at most once per `FX_REFRESH_MINUTES` (60). The app server needs outbound HTTPS to `api.frankfurter.dev`. While Frankfurter is down, pages keep the last stored rates with their date, and one `system.job_failed` entry is written per interval.
- **Monitoring.** A failing job writes `system.job_failed` to the audit log (`/admin/audit`, action filter). Alert on any such entry. A scheduled article still `scheduled` more than 60 s after its time also means the runner is not running.
- **Purge verification.** After `article-purge` has run:
  - No row in `articles` should have `purge_after` in the past.
  - `npm run db:verify-backup` on a fresh backup must report 0 missing bodies. Every remaining article must still have its files.

## 7. Backup and restore (D-P2)

- `npm run db:backup` copies three things into `.data/backups/<timestamp>/`, then checks the copy:
  - the database, with SQLite's online backup (safe while the app runs)
  - `CONTENT_STORE_DIR` → `content/` (only with `CONTENT_STORE_DRIVER=local`)
  - `MEDIA_DIR` → `media/` (only with `MEDIA_STORE_DRIVER=local`)
- With the R2 drivers (§9) the bodies and images stay in their buckets. The backup copies the database only, and the check asks the bucket for every referenced key instead (`bodies checked in: bucket`).
- The check covers SQLite integrity, row counts, and every referenced article body and image file. A copy that fails the check exits 1.
- Pass a target directory with `npm run db:backup -- <dir>`. Ship the folder off the machine; a backup on the same disk is not a backup.

**Restore drill** (run at least once before launch, then quarterly):

1. `npm run db:verify-backup -- <backup dir>` must print `OK`.
2. Stop the app.
3. Copy the backup's files back into place:
   - `db.sqlite` → `DATABASE_FILE`; also delete any `-wal` / `-shm` files next to the target.
   - `content/` → `CONTENT_STORE_DIR`
   - `media/` → `MEDIA_DIR`
4. Start the app. Open an article as a premium member (full text) and as anonymous (preview only). Then sign in as an admin and check `/admin/audit`.

- **R2 objects are not copied by `db:backup`.** Article bodies are versioned by key and never overwritten, so the risk is deletion (an operator mistake, a leaked token). Keep a separate copy of the private bucket, e.g. a periodic `rclone sync` to another account or provider. Keep the API token in the secret manager only.
- Once D-P2 is decided, the managed database keeps its own backups; `db:verify-backup` stays as the restore check.

## 8. Browser smoke suites (E2E)

- `npm run e2e` runs `e2e/suites/*.mjs` in headless Chrome against `E2E_BASE_URL` (default `http://localhost:3000`). Set `CHROME_PATH` if Chrome is not in a standard place.
- Run a single suite with `npm run e2e -- p2`.
- Prerequisites:
  - `npm run db:seed:fixtures` (test accounts) and `npm run db:seed:demo` (demo articles).
  - The app must run under `next dev`, because the p1 suite reads mail from `/dev/mailbox`, which is 404 in production.
- Every run leaves data in the database: E2E articles (moved to the trash or published), comments and topics. **Never point it at production.**
- CI (`.github/workflows/ci.yml`) runs `verify`, then the E2E job on a fresh database.

## 9. Cloudflare R2 (D-P1)

Two buckets, accessed with the S3 API (`src/server/storage/s3.ts`). The same code works with Backblaze B2, AWS S3 or MinIO if the provider ever changes.

| Bucket | Holds | Access |
|---|---|---|
| private, e.g. `vtn-content` | article bodies (HTML, every version) | **Never public.** No custom domain, no r2.dev URL. The server reads through presigned URLs that live `SIGNED_URL_TTL_SECONDS` (300 s) and never leave it. |
| public, e.g. `vtn-media` | article images (content-hash keys, immutable) | Custom domain such as `img.<domain>`, served from the Cloudflare CDN with `Cache-Control: public, max-age=31536000, immutable`. |

**Setup**

1. Cloudflare dashboard → R2 → create both buckets. Choose the Asia-Pacific location hint, since readers are in Japan.
2. Private bucket: leave public access off.
3. Public bucket: Settings → Custom Domains → connect `img.<domain>`. The domain's DNS must be on Cloudflare.
   - The `*.r2.dev` address is rate-limited and for development only; `check:prod` warns about it.
4. R2 → Manage API tokens → create a token with **Object Read & Write**, limited to these two buckets. Note:
   - the Access Key ID;
   - the Secret Access Key;
   - the S3 endpoint `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`.
5. Environment (secret manager, not the repository):
   ```
   CONTENT_STORE_DRIVER=s3
   MEDIA_STORE_DRIVER=s3
   S3_ENDPOINT=https://<ACCOUNT_ID>.r2.cloudflarestorage.com
   S3_REGION=auto
   S3_ACCESS_KEY_ID=…
   S3_SECRET_ACCESS_KEY=…
   S3_CONTENT_BUCKET=vtn-content
   S3_MEDIA_BUCKET=vtn-media
   MEDIA_BASE_URL=https://img.<domain>
   ```
   - The app refuses to start if a value is missing, or if both bucket names are the same (bodies must never sit in the public bucket).
   - `MEDIA_BASE_URL` must also be set when running `next build`, so `next/image` may load from that domain.
6. `npm run check:storage` must print only PASS lines:
   - private bucket: read through a presigned URL;
   - private bucket: refused **without a signature** and **with an altered expiry**;
   - public bucket: a test image is readable at `MEDIA_BASE_URL` without a signature.
7. If the database already has articles (staging, or a move from the local drivers):
   1. `npm run storage:upload-local` copies `CONTENT_STORE_DIR` and `MEDIA_DIR` into the buckets. It can be re-run; existing objects are skipped.
   2. `npm run db:verify-backup -- <a fresh backup>` must report 0 missing.
   - Image URLs saved as `/media/...` keep working: the /media route reads from the bucket.
8. `npm run check:prod`: `CONTENT_STORE_DRIVER` and `MEDIA_STORE_DRIVER` show `ok`.

**Token rotation**

1. Create the new token.
2. Update `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` and restart.
3. Run `npm run check:storage`.
4. Delete the old token.

Presigned URLs issued with the old token stop working once it is deleted. They live only 5 minutes and stay on the server, so nothing visible breaks.

**Cost watch (free tier, checked 2026-12-01)**

- Free each month: 10 GB-month of storage, 1 M Class A operations (writes) and 10 M Class B operations (reads). There is no egress charge.
- Each full-article read by a member is one Class B operation. Images are served from the CDN cache.
- Set a billing notification in the Cloudflare dashboard.

## 10. Mail: Brevo (D-P3)

The app writes every mail to `email_outbox`. With `MAIL_DRIVER=brevo`, the `mail-delivery` job (every runner tick, about 30 s) sends them through the Brevo API (`src/server/mail/delivery.ts`). Mails queued by the other jobs go out in the same tick.

**Setup in Brevo**

1. **Authenticate the sending domain:** Senders, Domains & Dedicated IPs → Domains → add `<your-domain>`.
   - Brevo shows DNS records: a Brevo code (TXT), DKIM, and a DMARC suggestion.
   - Add them at the domain's DNS (Cloudflare, if the domain is there for R2) and press "Authenticate".
   - Without SPF/DKIM/DMARC, Gmail and Yahoo! JAPAN put the mail in spam or reject it.
   - Start DMARC with `p=none` and tighten it once the reports are clean.
2. **Sender:** Senders → add `no-reply@<your-domain>` with the name `Vietnam Today News`.
3. **API key:** SMTP & API → API Keys → generate a key. It is shown once; put it in the secret manager.
4. **Authorised IPs:** if the account restricts API calls to authorised IPs (Security), add the app server's outbound IP. Otherwise every call is refused with 401.
5. **Environment:**
   ```
   MAIL_DRIVER=brevo
   BREVO_API_KEY=xkeysib-…
   MAIL_FROM_ADDRESS=no-reply@<your-domain>
   MAIL_FROM_NAME=Vietnam Today News
   SUPPORT_EMAIL=support@<your-domain>   # used as Reply-To
   ```
6. **Test:** `npm run check:mail -- <an address you can read>` must print PASS, and the mail must arrive in the inbox, not spam. In Gmail, "Show original" should show `SPF: PASS`, `DKIM: PASS`, `DMARC: PASS`.
7. `npm run check:prod`: `MAIL_DRIVER` shows `ok`.

**Behaviour**

- **Priority:** transactional mail (verification, password reset, email change, account setup) first, then plan notices, then the digest.
- **Daily limit:** at most `MAIL_DAILY_LIMIT` (300, the free plan) per rolling 24 hours. A large digest therefore never blocks sign-ups; what does not fit waits for the next window.
- **Digest age:** a digest not sent within 20 hours is dropped instead of arriving a day late.
- **Test domains:** addresses on `.test`, `.example`, `.invalid`, `.localhost` and `.local` are never sent. This covers fixtures and deleted-account tombstones.
- **Temporary errors** (429, 5xx, network, `not_enough_credits`): retried after 1, 2, 4, 8 and 16 minutes. After 6 attempts the mail is `failed` and audited as `system.mail_failed`.
- **Rejected address** (other 400s): `failed` at once and audited.
- **Refused key or account** (401/403): the mail stays queued and sending pauses for 15 minutes. One `system.job_failed` entry is written per pause.
- **Clean-up:** sent, failed and skipped rows are deleted after `MAIL_OUTBOX_RETENTION_DAYS` (7), because they contain links with tokens.

**Monitoring**

- Alert on `system.mail_failed` and on `system.job_failed` for `mail-delivery` in `/admin/audit`.
- To see the queue: `SELECT status, category, count(*) FROM email_outbox GROUP BY 1, 2;`. Many `pending` rows means the daily limit has been reached; upgrade the Brevo plan or raise `MAIL_DAILY_LIMIT` with it.

**To verify on the first real digest:** whether Brevo passes the `List-Unsubscribe` / `List-Unsubscribe-Post` headers through. Check "Show original" in Gmail. The unsubscribe link in the mail body works either way.

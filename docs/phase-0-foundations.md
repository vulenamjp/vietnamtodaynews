# Phase 0 — Foundations: status

Scope from `vietnam-today-news-implementation-plan-en.md` §6: US-50, US-53, US-51, US-15, US-14 (45 AC).

## What exists

| Piece | Location | Notes |
|---|---|---|
| Config module (A-P6) | `src/server/config.ts` | Every "(default)" value, overridable by env; signing key has **no default** |
| DB schema + ORM | `src/server/db/schema.ts`, `src/server/db/client.ts`, `drizzle/` | Drizzle over better-sqlite3; migrations applied on open. Tables: `users`, `audit_log`, `categories`, `articles` (metadata + `content_key` only) |
| Append-only audit log | `drizzle/0001_audit_log_append_only.sql`, `src/server/audit/audit-log.ts` | SQLite triggers abort UPDATE/DELETE; writer exposes append + filtered/paginated read only |
| Private content store | `src/server/storage/` | `ContentStore` interface (put/get/delete/exists). Dev adapter = local folder + HMAC-signed URLs, 5 min TTL; `get()` signs and reads in-process, the URL never leaves the server |
| Dev CDN endpoint | `src/app/dev-cdn/[...key]/route.ts` | Bucket stand-in for external checks: no/invalid/expired signature → 403. Disabled in production |
| Sanitize on save | `src/server/content/sanitize.ts` | Allowlist (sanitize-html); scripts, `on*`, `javascript:`/`data:` URLs stripped; idempotent |
| Body save with consistency | `src/server/content/article-content.ts` | Versioned keys; file written first, DB pointer in a transaction, new file removed if the DB write fails |
| Seed | `scripts/seed.ts`, `src/server/seed/seed-system-admin.ts` | Env-only credentials, idempotent, `must_change_password = true` |
| Test fixtures | `src/server/testing/fixtures.ts`, `scripts/seed-fixtures.ts` | The section-11 actors (test-only passwords); plan states materialise in Phase 1 |
| CI | `.github/workflows/ci.yml` | lint → typecheck → test → migrate → build |

## Commands

```bash
cp .env.example .env.local        # then set CONTENT_SIGNING_KEY (≥ 32 chars)
npm run db:migrate                # create / update .data/dev.sqlite
SEED_ADMIN_EMAIL=… SEED_ADMIN_PASSWORD=… npm run db:seed
npm run db:seed:fixtures          # optional: shared test actors (refuses in production)
npm test                          # vitest
npm run check:dev-cdn             # needs `npm run dev`; checks 403/200 over HTTP
```

Seed exit codes: `0` created or "A system admin already exists, skipping." (agreed behaviour for AC-15.03), `1` missing/invalid variable, `2` unexpected error.

## Acceptance-criteria coverage

✅ = covered by an automated test now · ⏳ = foundation ready, the AC completes when the named phase builds the surface it needs.

| AC | Status | Where |
|---|---|---|
| 15.01–15.07, 15.10 | ✅ | `seed-system-admin.test.ts` (15.02 scans the source tree for the sample credentials) |
| 15.08, 15.09 | ⏳ Phase 1 (US-01 login) | Flag `must_change_password` is set by the seed and tested; enforcement happens at sign-in |
| 14.01, 14.07, 14.08, 14.09, 14.10 (query layer) | ✅ | `audit-log.test.ts` (14.08 runs raw SQL on the app connection) |
| 14.02–14.06 | ⏳ per feature | Event catalogue (7 account / 4 plan / 13 article / security) and writer exist; each feature emits its events in its own phase |
| 14.10 (UI), 14.11 | ⏳ Phase 1 | Needs sessions + the authorization layer |
| 50.01, 50.03–50.06 | ✅ | `article-content.test.ts`, `content-store.test.ts` |
| 50.02 | ✅ by design | All DB access goes through Drizzle in `src/server/db`; re-check when the production DB (D-P2) is chosen |
| 50.07 | ⏳ Phase 4 | Lists will query metadata only; test when home/category are wired to the DB |
| 51.01–51.06 | ✅ | `sanitize.test.ts`, `article-content.test.ts` |
| 51.07, 51.08 | ⏳ Phase 4 (preview) | Sanitizer is idempotent and closes dangling tags, so it can re-check the cut fragment |
| 53.01, 53.02, 53.03, 53.05, 53.07, 53.09 | ✅ | `content-store.test.ts`, `check:dev-cdn` |
| 53.04 | ⏳ Phase 4 | No API returns a signed URL today; the response-scan test arrives with the article page |
| 53.06 | ⏳ Phase 3 | Signing observer (`onSign`) exists for the signing log; unpublish wiring comes with US-34 |
| 53.08 | ⏳ Phase 2 | Public image upload comes with authoring |

## Decisions taken in this phase

- **ORM:** Drizzle + better-sqlite3 (dev). Production DB still open (D-P2).
- **Append-only on SQLite:** triggers instead of GRANTs (SQLite has no users). On the production DB also `REVOKE UPDATE, DELETE ON audit_log` from the app role.
- **Password hashing:** scrypt from `node:crypto` (no native dependency), parameters stored in the hash.
- **Job actor in audit log:** `actor_id = NULL`, `actor_label = "system:<job>"` (AC-14.03 convention). Failed sign-in: `actor_label = "anonymous:<attempted email>"` (AC-14.05 convention).
- **Content versions:** a save never overwrites the current file; old versions are removed by the 30-day purge (Phase 2).
- **No `config` DB table yet:** defaults are configured by environment variables; a DB-backed admin setting can be added if operators need runtime changes.

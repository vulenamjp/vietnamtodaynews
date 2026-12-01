# Vietnam Today News — Implementation Plan

**Source of truth:** `vietnam-today-news-user-stories-detailed-en.md` — 40 user stories, 412 atomic acceptance criteria (AC), 23 permission rules (PERM-01..23), 30 lifecycle transitions (TRANS-01..30), 27 settled decisions (DEC-01..27), 4 assumptions (ASM-01..04, all confirmed by 2026-12-01).
**Scope in one line:** a paywalled news system — editorial workflow (reporter → reviewer → publish) with an account-based Premium reading plan, manual plan activation, and a strict preview/paywall boundary.
**Priorities:** 32 stories are P0, 8 are P1. No P2 stories exist in the current set, so sequencing is driven by dependencies, not by dropping scope.

---

## 1. Planning assumptions

These are planning assumptions for this document, not decisions taken elsewhere. Change them and the timeline in §7 scales accordingly.

| # | Assumption |
|---|---|
| A-P1 | Team: 2 full-stack engineers, 1 frontend engineer, 1 QA engineer (50%), 1 product owner (Alex, part-time for decisions/UAT). |
| A-P2 | Sprint = 2 weeks. Estimates are in sprint ranges per phase, not calendar commitments. |
| A-P3 | The reference UI already exists as screens (`src/app` in the source project); this plan covers behaviour, APIs, data and infrastructure behind those screens, plus wiring the screens to real APIs. |
| A-P4 | No payment gateway in this release (DEC, US-06/US-16): plan activation/renewal/cancellation is manual by admin. |
| A-P5 | Development database is SQLite (US-50); production database is an open decision (§10, D-P2) but must sit behind the same ORM/abstraction layer. |
| A-P6 | All default values in the stories are configuration, not constants: login lock 5 attempts / 15 min, remember-me 30 days, reset link 60 min, renewal reminder ≤ 7 days, preview `min(⌊total/3⌋, 300)` characters, trash retention 30 days, scheduled-publish delay ≤ 1 min, signed URL 5 min, ranking window 1 view/article/hour and top 4, cache refresh ≤ 1 min. They are implemented once, in a single config module, in Phase 0. |

## 2. Build order — why it is not the epic order

The story dependencies contain runtime references forward and backward (e.g. US-20 "depends on" US-50/US-53; US-33 lists display surfaces that are built later). Building strictly in epic order would force the article epic to be built before its storage layer exists. The plan therefore uses **build-time dependency order**:

```text
Foundation (storage, sanitize, signed URL, audit, seed)
  → Identity & plans (auth, accounts, premium lifecycle)
    → Authoring (articles, revisions, trash)
      → Review & publishing (queue, approve, publish, schedule, unlock window)
        → Reading & paywall (preview, full read, expired-plan read)
          → Discovery & SEO (search, ranking, sitemap, cache policy)
            → Hardening & launch
```

Critical path: US-15 → US-01 → US-16 → US-20 → US-23 → US-32 → US-33 → US-40 → US-48.
Any slip in Phase 0 or Phase 1 moves the whole launch; Phases 4–5 have float because their surfaces can be stubbed with published-article fixtures.

## 3. Architecture decisions to lock in Phase 0

| # | Decision | Plan position (from the stories) |
|---|---|---|
| D-A1 | App framework | Next.js (App Router, TypeScript) — the stories assume RSC payloads, full-route cache / ISR behaviour and server rendering of article bodies (US-40, US-52). Article bodies are rendered **on the server only**; locked content must never appear in HTML, RSC payload, client props or JSON-LD. |
| D-A2 | Data layer | ORM/abstraction over SQLite in development (US-50). No business logic may call the DB or the file store directly — all content access goes through one storage service (US-50/US-53). |
| D-A3 | Content storage | Metadata in DB; article body as versioned HTML files in a **private** bucket, read by the server only via signed URLs (5 min default, key from env/secret manager, never sent to any client). Images are public. Development simulates the same contract with a local folder + locally signed URLs, so 403/expiry behaviour is testable from day one (US-53). |
| D-A4 | Sanitization | Sanitize **on save** against an allowlist (US-51); preview generation and the full-text index are built only from sanitized HTML. Preview pages additionally send a CSP that blocks inline scripts (US-31). |
| D-A5 | Authorization | Every permission check runs **on the server**; hiding UI buttons is cosmetic. Denied API calls return 403 and write an audit record (PERM rules). Reading rights are evaluated **per request from plan data in the DB**, never from session/token claims (US-16). |
| D-A6 | Audit log | Append-only at the database level: the application DB user has no UPDATE/DELETE grant on the audit table (US-14). The audit writer is a Phase 0 platform service, not per-feature code. |
| D-A7 | Background jobs | One job runner with idempotent, retrying jobs and audit entries on failure: scheduled publish (US-36), physical deletion after 30 days (US-25), plan expiry transition (US-16), ranking refresh ≤ 10 min (US-45), unlock-window expiry / cache refresh (US-37/US-52). Jobs must never double-publish (idempotency key per article + scheduled time). |
| D-A8 | Cache policy | Full-content responses: `Cache-Control: private, no-store`, excluded from shared caches (Next.js full-route cache, ISR, CDN edge). Preview responses may use shared cache with a cache key that distinguishes preview vs full. Publish/unpublish/delete/unlock-expiry events invalidate related cache immediately (US-52). |
| D-A9 | Search | Title search for everyone (US-46); full-text search only for active-premium members and editorial roles (US-48). Dev index: SQLite FTS5 built from sanitized HTML at publish time, removed on unpublish/delete. Japanese text must not depend on whitespace tokenisation — verify the FTS5 tokenizer choice with Japanese fixtures in Phase 5's first sprint. |
| D-A10 | Slugs & timestamps | Slug = `{category}-{words}-{8-char public id}` (decision 2026-11-30), composed by the system, follows category / words until first publish, locked forever after (US-20/US-33). `original_published_at` is immutable once set; revision publishes and re-publishes update `updated_at` only (US-33/US-47). Display format `YYYY年M月D日 HH:MM` (JST). |

## 4. Data model (build in Phase 0, extend per phase)

| Table / store | Key fields | Introduced |
|---|---|---|
| `users` | id, email (unique), password_hash, role (`system-admin`/`admin`/`reviewer`/`reporter`/`member`), status (active/locked), must_change_password, created_at | Phase 0/1 |
| `sessions` | id, user_id, expires_at (30 days if remember-me, else session), invalidated_at | Phase 1 |
| `password_reset_tokens` | token_hash, user_id, expires_at (60 min), used_at (single-use) | Phase 1 |
| `plans` | id, user_id, cycle (monthly/yearly), status (pending/active/expired/cancelled), starts_at, expires_at, cancelled_at, admin_note | Phase 1 |
| `plan_requests` | id, user_id, cycle, status (pending only one per account), created_at | Phase 1 |
| `audit_log` | id, actor_id, action, target_type, target_id, result (success/denied), reason/note, created_at — append-only | Phase 0 |
| `categories` / `topics` | id, name, parent topic | Phase 2 |
| `articles` | id, slug (unique, locked flag), title, category_id, topic_id, sapo, cover_image + alt + caption, author_id (owner), keywords, reading_time, status (TRANS states), original_published_at, published_at, updated_at, last_editor_id, deleted_at, purge_after | Phase 2 |
| `article_revisions` | id, article_id, status (rev_draft/rev_in_review/rev_approved/rev_scheduled), content_key, metadata snapshot — max one open revision per article | Phase 2/3 |
| `content_files` (store, not DB) | versioned HTML files, key = article/revision + version/hash; DB stores only the key | Phase 0/2 |
| `unlock_windows` | id, article_id, starts_at, ends_at, created_by, cancelled_at | Phase 3 |
| `schedules` | id, target (article/revision), publish_at (JST), set_by, status, idempotency_key | Phase 3 |
| `saved_articles` | user_id, article_id, created_at | Phase 4 |
| `article_views` | article_id, visitor_key, hour_bucket — editorial roles and known bots excluded at write time | Phase 5 |
| `articles_fts` (FTS5) | title + full text from sanitized HTML, article_id — published articles only | Phase 5 |
| `config` | all A-P6 defaults | Phase 0 |

## 5. API surface (grouped, server-enforced)

- **Auth:** login (lockout + IP throttle), logout (server-side session invalidation), register, email verification, forgot/reset password, change password (invalidates other sessions).
- **Accounts (admin):** CRUD + lock/unlock + role change with PERM guards (admin cannot touch admin/system-admin accounts; last active system admin cannot be demoted/locked/deleted), user list with filters + pagination.
- **Plans (admin):** pending-request list, activate, renew, cancel (reason required); member: my plan status, submit plan request.
- **Articles (editorial):** create, edit (with withdraw-to-draft and revision flows), delete to trash, submit for review, my-articles list; trash list/restore (admin).
- **Review & publishing:** review queue, preview (full + anonymous-preview + diff), approve/reject (reason required on reject), publish, unpublish (reason required), schedule/cancel schedule, set/edit/cancel unlock window.
- **Reading (public/member):** home, category/topic lists (metadata only), article page (preview or full per reading rights), save/unsave + saved list, share URL, font size preference.
- **Discovery:** title search (all), content search (premium/editorial only, 403 otherwise), ranking (24 h / 7 days), `sitemap.xml` + news sitemap, JSON-LD generation.
- **Platform (internal):** signed-URL issuer (server only), storage service, job runner, audit writer, cache invalidator.

Every mutating endpoint: permission check → state-transition check (TRANS rules) → audit record (success and denied).

## 6. Phases

### Phase 0 — Foundations (Sprint 0–1)
**Stories:** US-50 (7 AC), US-53 (9 AC), US-51 (8 AC), US-15 (10 AC), US-14 (11 AC) — **45 AC**
**Deliverables:** repo + CI skeleton wired to the existing screens; config module (A-P6); DB schema + ORM layer; storage service with local signed-URL simulation; sanitize-on-save pipeline; audit writer with append-only grants; seed script for the first system admin (env-driven, idempotent, forces password change on first login); shared test actors/fixtures from the stories' reference data.
**Exit gate:** seed creates exactly one system admin on an empty DB and is a no-op on re-run; a private HTML file returns 403 without a signature and 200 with a valid one, and expires; a `<script>`/`onclick`/`javascript:` payload is stripped on save; audit rows cannot be updated/deleted with the app DB user.

### Phase 1 — Identity, accounts & premium plans (Sprint 2–3)
**Stories:** US-01 (15), US-02 (6), US-03 (10), US-04 (12), US-06 (11), US-16 (13), US-05 (9), US-10 (11), US-11 (9), US-12 (10), US-13 (10), US-17 (10) — **126 AC**
**Deliverables:** full auth/session lifecycle incl. lockout and remember-me; registration + email verification; admin account management enforcing PERM-01..23 (incl. last-system-admin guard); manual plan lifecycle (request → activate/renew/cancel, automatic expiry job); member plan-status page with ≤ 7-day renewal reminder; session invalidation on lock/delete/role change (US-17, pending ASM-01/ASM-02 confirmation for article side effects).
**Exit gate:** every PERM rule has a passing API-level test (403 + audit on denial, not only UI); an activated plan changes reading rights on the very next request; a locked/deleted user's sessions die immediately.

### Phase 2 — Authoring (Sprint 4–5)
**Stories:** US-20 (12), US-21 (15), US-22 (12), US-23 (13), US-24 (7), US-25 (10) — **69 AC**
**Deliverables:** article CRUD with metadata in DB + versioned HTML in the private store; slug uniqueness + lock-after-first-publish groundwork; ownership enforcement (reporter = own articles only, 403 at the API); withdraw-to-draft; revision entity for published articles (one open revision max); required-field gate on submit-for-review; trash (soft delete) with restore-to-draft and the 30-day physical-purge job (metadata + all HTML versions + orphaned images).
**Exit gate:** TRANS-01..20 happy paths pass; a reporter cannot read/modify another reporter's draft by direct API call; a restored article returns as `draft`; purge job removes exactly the articles past 30 days in trash (29/30/31-day boundary tests pass).

### Phase 3 — Review & publishing (Sprint 6–7)
**Stories:** US-30 (7), US-31 (7), US-32 (10), US-33 (13), US-34 (12), US-36 (15), US-37 (17) — **81 AC**
**Deliverables:** review queue (articles + revisions, oldest first, filter by category/author); reviewer preview (full, anonymous preview, revision diff, CSP); approve/reject with mandatory reason; publish/unpublish with all side effects (home/category/ranking/search/sitemap visibility, slug lock, immutable original publish time, signed-URL issuance stop on unpublish); JST scheduling with ≤ 1 min delay, idempotent job, cancel/reschedule; per-article unlock windows (default start = publish time, follows rescheduling, label swap 会員限定 → 「期間限定で無料公開中」, automatic re-lock + cache refresh).
**Exit gate:** a scheduled article is invisible before its time and published exactly once; unpublishing removes the article from URL (404), lists, ranking, search and sitemap in the same request cycle; an unlock window makes the article fully readable by anonymous and crawlers only while the article is `published` and the window is open.

### Phase 4 — Reading & paywall (Sprint 7–8, overlaps Phase 3)
**Stories:** US-40 (14), US-41 (7), US-47 (9), US-42 (8), US-43 (8) — **46 AC**
**Deliverables:** the preview engine — character count excluding whitespace/HTML, grapheme-safe, `min(⌊total/3⌋, 300)`, cut back to the nearest `。！？`, valid closed HTML, no post-cut images/tables, blur layer + CTAs to `/login` and `/subscribe`, and the security property that locked text appears **nowhere** in the response (HTML, RSC, props, JSON-LD); full reading for active premium and editorial roles; expired/cancelled-plan reading against `original_published_at` (latest expiry across cycles, `≤` boundary); home/category browsing from DB metadata only, with the 会員限定 badge rule; reader tools (save with login redirect, saved list hides unpublished, share, font size 標準/大).
**Exit gate:** the worked examples pass exactly (600→200, 900→300, 3,000→300, 90→30, 1 char→0); a marker string placed after the cut point returns 0 matches in the full HTTP response for anonymous, pending, expired (newer article) and crawler user-agents; an expired member reads in full exactly the articles whose original publish date is ≤ their latest expiry.

### Phase 5 — Discovery, SEO & cache (Sprint 9)
**Stories:** US-44 (9), US-45 (9), US-46 (9), US-48 (10), US-52 (8) — **45 AC**
**Deliverables:** JSON-LD `NewsArticle` without full `articleBody`, `isAccessibleForFree`/`hasPart` (`.article-paywall`) switching with unlock windows, meta/OG/canonical, sitemaps driven by publish events; view counting (1 view/article/hour/visitor, editorial + known bots excluded) and 24 h / 7-day rankings (top 4 on home, per-category ranking, refresh ≤ 10 min); title search for everyone (metadata only in results); content search with FTS5 index lifecycle tied to publish/unpublish/delete, excerpts with highlighting, hard 403 for non-premium/non-editorial callers; cache policy per D-A8 with event-driven invalidation.
**Exit gate:** searching a locked article's body text as anonymous/free member returns nothing and the API returns 403 for content search; ranking drops an unpublished article immediately; a full-content response is never served from a shared cache to a second, less-privileged user (two-user cache test).

### Phase 6 — Hardening & launch (Sprint 10)
**Stories:** none new — regression and productionisation of all 412 AC.
**Deliverables:** full PERM × role test matrix run at API level; TRANS invalid-transition suite; security review focused on the four leak surfaces (preview payload, cache, signed URL, search index); load check on home/article/search; production environment (production DB per D-P2, real private bucket + CDN for public images, secret management for the signing key, email delivery for verification/reset); backup + restore drill; runbook (seed, key rotation, job monitoring, purge verification); UAT with Alex on the reference screens; go/no-go checklist.
**Exit gate (launch criteria):** 100% of P0 AC test cases pass; no open defect that leaks locked content, grants wrong permissions, or loses article data; ASM-01..04 resolved or explicitly accepted in writing (§10).

## 7. Timeline & milestones

Assumes A-P1/A-P2 (5-person team, 2-week sprints). Total: **11 sprints ≈ 22 weeks** including launch. A smaller team stretches Phases 1–3 first; do not compress Phase 0 or Phase 6.

```mermaid
gantt
    title Vietnam Today News — delivery timeline (sprints)
    dateFormat X
    axisFormat Sprint %s
    section Phase 0 Foundations        :p0, 0, 2
    section Phase 1 Identity & Plans   :p1, 2, 4
    section Phase 2 Authoring          :p2, 4, 2
    section Phase 3 Review & Publish   :p3, 6, 2
    section Phase 4 Reading & Paywall  :p4, 7, 2
    section Phase 5 Discovery & SEO    :p5, 9, 1
    section Phase 6 Hardening & Launch :p6, 10, 1
```

| Milestone | End of | Demonstrable outcome |
|---|---|---|
| M0 Foundation ready | Sprint 1 | Seeded system admin logs in; private content storage + sanitize + audit proven by tests |
| M1 Accounts & plans live | Sprint 3 | Admin manages accounts and activates a premium plan manually; rights change on next request |
| M2 Authoring complete | Sprint 5 | Reporter creates, edits, submits and (soft-)deletes own articles end to end |
| M3 Publishing complete | Sprint 7 | Reviewer approves, publishes, schedules and unlocks articles; unpublish is total |
| M4 Paywall complete | Sprint 8 | Anonymous sees a correct preview; premium reads all; expired reads only pre-expiry articles |
| M5 Discovery complete | Sprint 9 | Search, ranking, SEO and cache policy behave per stories |
| M6 Launch | Sprint 10 | Production go-live after hardening gate |

## 8. Testing strategy

- **Test cases are generated from the AC, 1-to-1** (AC-xx.nn ↔ TC-xx.nn, 412 cases minimum), plus the PERM matrix (23 rules × 6 roles) and TRANS invalid-transition cases. Cases are written in the same sprint as the story, not after.
- **Levels:** unit (preview counter, expiry comparison, slug rules), API/permission (every PERM rule and every 403/404 case), job tests with a fake clock (schedule, purge, plan expiry, ranking, unlock expiry), end-to-end on the reference screens for the critical path in §2.
- **Non-negotiable security tests** (fail = block release): locked-text marker absent from anonymous responses (HTML/RSC/JSON-LD); content-search index never returned to non-premium callers; signed URL never present in any client response; full content never shared-cached; admin cannot mutate admin/system-admin accounts via API; last system admin cannot be removed.
- **Fixtures:** the shared test actors and articles defined in the stories (members per plan status, articles per lifecycle state, articles of 90/600/900/3,000 characters) are built in Phase 0 and reused by every phase.
- **Environments:** dev (SQLite + local signed store), staging (production-like DB + real private bucket), production.

## 9. Risks & mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Locked content leaks via RSC payload, shared cache or search index (US-40/48/52) | Critical — paywall void | Server-only rendering (D-A1), cache policy (D-A8), marker-string tests in CI from Phase 4 on; security review in Phase 6 |
| Signed URL leaks to a client (US-53) | Critical | URLs issued and consumed server-side only; response scanning test; signing key in secret manager, rotatable |
| Scheduler double-publishes or misses (US-36) | High — wrong-time news | Idempotency keys, fake-clock tests, job audit + alerting, retry policy from Phase 3 |
| Japanese full-text search tokenisation fails (US-46/48) | High | Tokenizer spike with Japanese fixtures in the first week of Phase 5; fallback: n-gram index |
| Plan-rights logic uses stale session data (US-16) | High | Per-request DB check (D-A5); test: cancel a plan while the member is mid-session, next request must downgrade |
| Reporter's articles mishandled when account is locked/deleted (US-17) | High | Blocked on ASM-01/ASM-02 (§10) before Phase 1 exit; default in stories is marked [ASSUMPTION] |
| 30-day purge deletes the wrong data (US-25) | High | Boundary tests 29/30/31 days; purge job dry-run mode in staging; audit every purge |
| Scope creep: payment gateway, free articles, site-wide unlock | Medium | Explicitly out of scope per DEC (US-06, US-37); changes go through the decision log, not directly into sprints |

## 10. Open decisions needed

From the stories (block the phase shown — decide before that phase's exit gate):

| ID | Question | Blocks | Current working assumption in the stories |
|---|---|---|---|
| ASM-01 | When a reporter account is deleted, are their **published** articles also unpublished and moved to trash? | Phase 1 exit (US-17) / Phase 2 | **Confirmed 2026-11-30: yes** |
| ASM-02 | Reporter's articles stay untouched when the account is locked; schedules set by a locked/deleted reviewer still run | Phase 3 (US-36) | **Confirmed 2026-11-30: yes, both** |
| ASM-03 | A plan cancelled by admin behaves like expiry at the cancellation date | Phase 4 (US-47) | **Confirmed 2026-12-01: yes** |
| ASM-04 | Every member (incl. no-plan) may save articles | Phase 4 (US-43) | **Confirmed 2026-12-01: yes** |

Plan-level decisions (not in the stories):

| ID | Question | Needed by |
|---|---|---|
| D-P1 | Production hosting target and CDN vendor for the private bucket / public images | Phase 0 (interface is fixed; vendor can be chosen as late as Phase 6 staging) |
| D-P2 | Production database (the ORM layer must hide it; SQLite is dev-only) | Phase 6 staging |
| D-P3 | Transactional email provider for verification / password reset | Phase 1 |
| D-P4 | Who operates plan activation (support mailbox / bank-transfer note format in US-16 admin notes) | Phase 1 UAT |

## 11. Definition of Done (per story)

1. All AC of the story pass as automated or scripted test cases (TC IDs referenced in the PR).
2. Permission and audit behaviour verified at API level where the story touches them.
3. No locked content in any client-visible payload (for reading/search/cache stories).
4. Config values used, never hard-coded, for every "(default)" number.
5. Audit events emitted for every action listed in US-14.
6. Story's screens wired to the real API (no mock data left).

## 12. Traceability

| Phase | Stories | AC |
|---|---|---|
| 0 — Foundations | US-50, US-53, US-51, US-15, US-14 | 45 |
| 1 — Identity & Plans | US-01, US-02, US-03, US-04, US-06, US-16, US-05, US-10, US-11, US-12, US-13, US-17 | 126 |
| 2 — Authoring | US-20, US-21, US-22, US-23, US-24, US-25 | 69 |
| 3 — Review & Publishing | US-30, US-31, US-32, US-33, US-34, US-36, US-37 | 81 |
| 4 — Reading & Paywall | US-40, US-41, US-47, US-42, US-43 | 46 |
| 5 — Discovery & SEO | US-44, US-45, US-46, US-48, US-52 | 45 |
| 6 — Hardening & Launch | — (regression of all stories) | — |
| **Total** | **40 stories** | **412 AC** |

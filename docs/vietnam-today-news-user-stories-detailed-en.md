# Vietnam Today News — Detailed User Stories, testable (ready for test case generation) — English version

> Origin: `~/workspace/user/files/user-stories.md`. This document **does not change any business decisions** in the original; it only splits the original criteria into atomic, measurable criteria, and adds the negative/boundary cases implied by the original. Every number marked **(default)** in the original is kept unchanged. Where no official decision exists yet, it is clearly marked **[ASSUMPTION]**.
>
> **Part 4 (added 2026-11-30, draft):** stories US-60…US-68 (Epic 7 — categories / sub-topics management, plan expiry email, change email, self-deletion, comments and moderation, daily digest, public read-only API), with PERM-24…PERM-29 and ASM-05…ASM-13, are in `vietnam-today-news-user-stories-part4-additions-en.md`.

---

## 1. Purpose

- To provide a set of user stories detailed enough for **developers to implement** and **testers to generate test cases directly** without having to ask again about conditions, boundary data, or expected results.
- Covered in Part 1:
  - Common section: conventions, roles, read permissions, the permission matrix in testable rule form, the article lifecycle and the revision lifecycle in testable transition form, context and technical constraints.
  - **Epic 1 — Authentication & accounts:** US-01 to US-06.
  - **Epic 2 — User administration:** US-10 to US-17.
- The remaining epics (Epic 3–6) are in the following parts of this document set; references in Part 1 to US-20+, US-30+, US-37, US-40+, etc. are dependency references only, not detailed content.

## 2. How to read this document

1. Read the **Common section (sections 3–9)** first: PERM-xx and TRANS-xx are shared rules, referenced by the ACs in each story instead of being repeated in full.
2. Each story has: the original story statement (kept unchanged), priority + reason, dependencies, preconditions, reference test data, and an Acceptance Criteria (AC) table.
3. Each AC row is **a single idea only**. An original bullet containing multiple conditions is split into multiple ACs.
4. The **Suggested TC** column is the starting point for writing test cases: 1 AC has at least 1 TC; a complex AC lists 2 TCs. The tester writes the full test case (steps, concrete test data for each run) based on this AC + suggested TC.
5. When an AC conflicts with the original, **the original wins** and the AC must be fixed; when an AC is marked [ASSUMPTION], the tester creates the test case in *pending confirmation* status until an official decision is made.

## 3. Identifier conventions

| Object | Format | Example | Rule |
|---|---|---|---|
| User story | `US-<2-digit number>` | US-01, US-16 | Keep the original's numbering; do not renumber. US-07, US-08, US-09, US-18, US-19 do not exist in the original. |
| Acceptance Criteria | `AC-<US number>.<2-digit sequence number>` | AC-01.01, AC-16.12 | Increasing order within each story; do not reuse a deleted ID (leave it blank and note it if removed). |
| Suggested test case | `TC-<US number>.<2-digit sequence number>` | TC-01.01 | Matches the sequence number of the corresponding AC when 1 AC = 1 TC; an AC with 2 TCs uses the suffixes `a`/`b`, e.g. TC-01.05a, TC-01.05b. |
| Permission rule | `PERM-<2-digit number>` | PERM-07 | Shared rule in section 7; an AC references it in the form "per PERM-07". |
| State transition rule | `TRANS-<2-digit number>` | TRANS-03 | Shared rule in section 8; includes both valid transitions and prohibited transitions. |
| Actor / test data | Fixed identifier name | `member_active@…` | Defined in section 10 and in each story; test cases must use exactly this name so data can be reused across stories. |

## 4. Priority definitions

| Level | Meaning | How it is handled in testing |
|---|---|---|
| **P0** | Release-blocking: if wrong, the system is unusable or content/permissions leak. Includes: authentication, server-side authorization, read permissions by plan, article lifecycle, plan activation. | All P0 ACs must have test cases and must pass before release. |
| **P1** | Important but with a temporary workaround (e.g. list filtering, renewal reminders, operational notes). | All P1 ACs have test cases; a P1 defect may be released with a clearly documented and accepted workaround. |
| **P2** | Convenience, presentation, experience optimization; does not affect permissions, money/plans, or data. | Has test cases for the main flow; a P2 defect does not block release. |

> In Part 1, Epic 1 and Epic 2 are mostly P0/P1 because they relate directly to accounts, plans, and authorization. The specific reason is stated in each story.

## 5. Test case types

| Type | Definition | Example in Part 1 |
|---|---|---|
| **Positive** | The correct flow with valid data and valid permissions, producing a successful result. | Correct login; admin activates a monthly plan. |
| **Negative** | Wrong/missing data, a state that does not allow it, or a flow that is rejected in a controlled way. | Wrong password; submitting a second plan request while one is already pending. |
| **Boundary** | Values at the boundary and immediately adjacent to a limit. | Wrong attempt 4 vs attempt 5; plan with exactly 7 days left vs 8 days; reset link at minute 59 vs 61. |
| **Security** | Checks against information leakage, password storage, session invalidation, email enumeration, and brute-force locking. | Generic login error message; passwords stored as hashes; after a password change, other sessions are invalidated. |
| **Permission** | An actor without permission calls the UI/API; the server must reject it. | Admin calls the API to edit a system admin account → HTTP 403 + audit log. |

An AC may have one main type; the **Type** column in the AC table records that main type. An actual test case may combine Security + Permission, but the AC still records only one main type for coverage counting.

## 6. Gherkin conventions

- Each AC uses exactly one **Given / When / Then** block in a single table cell, separated by `<br>`:
  - **Given** — the initial state: which role the actor is logged in as, what state the data is in.
  - **When** — a single action (or a single API call).
  - **Then** — the observable result.
- **Then** must be verifiable by at least one of: HTTP code / API response content, text or navigation on the UI, state in the database, or an audit log record. Do not use a vague Then such as "the system processes it correctly".
- Do not use "and/or" to combine two different results in one Then; split them into two ACs.
- Time is always understood as **JST (Asia/Tokyo)** unless an AC states otherwise. Plan expiry dates are compared by **day** (not by hour) when an AC says "original publish date ≤ expiry date".

## 7. Roles, plans, and read permissions

### 7.1 Role table

| Role (code) | Short description (per the original) |
|---|---|
| `system-admin` — System admin | Highest privilege, full system rights, including over admin accounts. There may be multiple system admins; the first one is created by seed (US-15). |
| `admin` — Admin | All rights, **except**: affecting system admin accounts (view only, read-only), and creating / editing / locking / deleting other admin accounts. |
| `reviewer` — Reviewer | Approves / rejects articles, publishes / unpublishes, schedules publishing, sets time-based content unlocking. |
| `reporter` — Reporter | Creates, edits, deletes, and submits for review **their own articles**. |
| `member` — Member | A reader who has registered an account. Read rights depend on plan status (section 7.2). |
| `anonymous` — Anonymous | A guest who is not logged in; not an account, but the state of "having no valid session". |

**Mandatory principles (apply to every AC about permissions):**

- Premium is **a plan attached to an account** (with a status, a start date, and an expiry date), **not a role**. Read rights must not be inferred from the `member` role alone.
- All permission checks are performed **on the server**. Hiding a button in the UI is only for convenience; an unauthorized API call is always rejected (**HTTP 403**) and **written to the audit log** (the event "operation rejected due to insufficient permission", see US-14).
- Read rights are checked **against the plan data in the database on each request**, not based on information stored in the session or token (US-16).

### 7.2 Read permission table (articles already `published`)

| Reader | Read rights for a published article |
|---|---|
| Anonymous | Preview version |
| Member with no plan, or with a plan **pending confirmation** | Preview version |
| Member with a plan **currently in effect** (premium) | All articles in full |
| Member with a plan **already expired** | In full, all articles whose **original publish date ≤ expiry date**; preview version for newer articles |
| Member with a plan **cancelled** | Same as an expired plan, with expiry date = cancellation date **[ASSUMPTION — assumption no. 3 in the final section of the original; no official decision yet]** |
| Editorial roles (`system-admin`, `admin`, `reviewer`, `reporter`) | All articles in full |

- When an article is in its **unlock window** (US-37), **every** reader, including anonymous, reads it in full.
- Preview length = **min(⌊total characters / 3⌋, 300) characters** (the detailed counting rule is in US-40, a later part).
- Only `published` articles are shown to readers; every other status returns **404** to readers and crawlers.

## 8. Permission matrix in testable rule form (PERM)

Each row of the original matrix is converted into at least one rule. "Allowed" means the API returns a successful result (200/201/204 depending on the endpoint) when the accompanying conditions are satisfied; "Prohibited" means the API returns **HTTP 403 + writes an audit log** (unless the rule specifies a different code, e.g. 404 for a reader viewing an unpublished article).

| ID | Action | Allowed | Prohibited / testable conditions |
|---|---|---|---|
| PERM-01 | View the home page, categories, ranking, search by title | `system-admin`, `admin`, `reviewer`, `reporter`, `member`, `anonymous` | No actor is prohibited. Test: anonymous, not logged in, can still call it and receives only `published` articles. |
| PERM-02 | Search by article content | `system-admin`, `admin`, `reviewer`, `reporter`; `member` **only when** the plan is in effect | `anonymous`: prohibited. `member` with no plan / pending confirmation / expired / cancelled: the API returns **403 + audit log**; the UI does not show the search-by-content option to these actors. |
| PERM-03 | Read a published article in full | Editorial roles: always allowed. `member`: per section 7.2 | `anonymous` and `member` not meeting the plan conditions: receive only the preview version; the locked content portion does **not** appear in the HTML/RSC payload/JSON of the response. Article in an unlock window: every actor reads it in full (the only exception). |
| PERM-04 | Save an article | `system-admin`, `admin`, `reviewer`, `reporter`, `member` (all plan statuses — per US-43, **[ASSUMPTION]** every member can save) | `anonymous`: clicking save → redirected to the login page; calling the save-article API directly → rejected (401 or 403 per the project's API standard — one code must be agreed and recorded in the test case; [ASSUMPTION] use 401 for not logged in). |
| PERM-05 | View an unpublished article (`draft` → `scheduled`, including `in_review`, `approved`, `unpublished`) | `system-admin`, `admin`, `reviewer`: all articles. `reporter`: **only articles they created themselves** | `member`, `anonymous`: return **404** (does not reveal existence). `reporter` viewing another reporter's unpublished article: return **404** [ASSUMPTION on the code: the original only says a reporter operates only on their own articles and readers receive 404 for unpublished articles; the test case must confirm 404 instead of 403 so existence is not revealed]. |
| PERM-06 | Create an article | `system-admin`, `admin`, `reporter` | `reviewer`, `member`, `anonymous`: the API returns **403 + audit log**. The creator becomes the article's owner. |
| PERM-07 | Edit a `draft` article | `system-admin`, `admin`: all articles. `reporter`: only their own articles | `reviewer`, `member`, `anonymous`: **403 + audit log**. `reporter` editing someone else's `draft`: **403 + audit log**. |
| PERM-08 | Withdraw an `in_review` / `approved` / `scheduled` article back to `draft` for editing | `system-admin`, `admin`: all articles. `reporter`: only their own articles | `reviewer`, `member`, `anonymous`: **403 + audit log**. Withdrawing a `scheduled` article must also cancel the schedule (TRANS-09). |
| PERM-09 | Create a revision for a `published` article | `system-admin`, `admin`: all articles. `reporter`: only their own articles | `reviewer`, `member`, `anonymous`: **403 + audit log**. At most **one** open revision per article (TRANS-17). |
| PERM-10 | Delete an unpublished article (into the holding table) | `system-admin`, `admin`: all articles. `reporter`: only their own articles, and only in `draft` or `unpublished` | `reviewer`, `member`, `anonymous`: **403 + audit log**. An `approved`/`scheduled` article: must be withdrawn to `draft` first before it can be deleted — deleting directly in `approved`/`scheduled` is rejected (see TRANS-13). |
| PERM-11 | Delete a `published` article (into the holding table) | `system-admin`, `admin` | `reporter` (including the article's owner), `reviewer`, `member`, `anonymous`: **403 + audit log**. When deleting, the system automatically unpublishes first (TRANS-14). |
| PERM-12 | Restore an article from the holding table | `system-admin`, `admin` | `reviewer`, `reporter`, `member`, `anonymous`: **403 + audit log**. Can only be restored within **30 days** of deletion (TRANS-15). |
| PERM-13 | Submit an article for review | `system-admin`, `admin`: all articles. `reporter`: only their own articles | `reviewer`, `member`, `anonymous`: **403 + audit log**. Can only be submitted from the `draft` status (TRANS-02). |
| PERM-14 | Approve / reject an article | `system-admin`, `admin`, `reviewer` | `reporter`, `member`, `anonymous`: **403 + audit log**. Special condition: `admin` **may** approve an article they created themselves; `system-admin` likewise, per full rights. Rejection requires a reason. |
| PERM-15 | Publish / unpublish / schedule / cancel schedule | `system-admin`, `admin`, `reviewer` | `reporter`, `member`, `anonymous`: **403 + audit log**. `admin` **may** publish an article they created themselves. Unpublishing requires a reason. |
| PERM-16 | Set a content unlock window for an article | `system-admin`, `admin`, `reviewer` | `reporter`, `member`, `anonymous`: **403 + audit log**. Set per article only; there is no site-wide mode. |
| PERM-17 | Create / edit / lock / delete a `reviewer`, `reporter`, `member` account | `system-admin`, `admin` | `reviewer`, `reporter`, `member`, `anonymous`: **403 + audit log**. `admin` may not set a password directly for someone else, only send a reset link (US-11). |
| PERM-18 | Activate / renew / cancel a premium plan | `system-admin`, `admin` | `reviewer`, `reporter`, `member`, `anonymous`: **403 + audit log**. Cancelling a plan requires recording a reason (US-16). |
| PERM-19 | View `admin`, `system-admin` accounts (read-only) | `system-admin`: views all accounts. `admin`: can view in **read-only** form | `reviewer`, `reporter`, `member`, `anonymous`: **403 + audit log** when calling the admin account list/detail API. For `admin`, "read-only" means every write operation on these accounts is prohibited per PERM-20/PERM-21. |
| PERM-20 | Create / edit / lock / delete an `admin` account | Only `system-admin` | `admin` (including on another admin account and on themselves in the aspects of creating/locking/deleting/changing role), `reviewer`, `reporter`, `member`, `anonymous`: **403 + audit log**. Exception: `admin` can still edit their own profile and change their own password (US-12). |
| PERM-21 | Any action on a `system-admin` account (create/edit/lock/delete/change role/send administrative actions) | Only `system-admin` | `admin`, `reviewer`, `reporter`, `member`, `anonymous`: **403 + audit log**. Additional constraint: the system always retains at least one active `system-admin` (PERM-22). |
| PERM-22 | Change one's own role | `system-admin`: **conditional** — only when, after the operation, at least one other active `system-admin` still remains | `admin`, `reviewer`, `reporter`, `member`: changing one's own role is always **403 + audit log**. The last active `system-admin`: self-demotion / self-locking / self-deletion are all blocked (the number of system admins does not go to 0). |
| PERM-23 | View the audit log | `system-admin`, `admin` | `reviewer`, `reporter`, `member`, `anonymous`: **403 + audit log** (this unauthorized call itself is also an event rejected due to insufficient permission). |


## 9. Lifecycles in testable rule form (TRANS)

### 9.1 Article lifecycle

Statuses: `draft`, `in_review`, `approved`, `scheduled`, `published`, `unpublished`, `deleted`. "Rejected" is **not** a separate status: the article returns to `draft` together with a reason.

| ID | Transition / Rule | Verifiable conditions & results | Typical prohibited transition (must be rejected) |
|---|---|---|---|
| TRANS-01 | `[*] → draft`: create an article | Only actors per PERM-06. The new article has status `draft`, has owner = creator, and its slug is not yet locked. | Article creation by `reviewer`/`member`/`anonymous` → 403 + audit log (PERM-06). |
| TRANS-02 | `draft → in_review`: submit for review | Only from `draft`; must pass the required-field check (title, category, content, featured image with alt — US-23). | `published → in_review`, `approved → in_review`, `unpublished → in_review` directly → rejected; status in the DB unchanged. |
| TRANS-03 | `in_review → draft`: reject (with reason) | Reason is **mandatory**; the article owner sees the reason. Writes an audit log event "rejected". | Rejecting without a reason → rejected at validation, status remains `in_review`. |
| TRANS-04 | `in_review → draft`: reporter withdraws it back | Only the article owner (reporter) or system admin/admin per PERM-08. | A reporter withdrawing someone else's article → 403 + audit log. |
| TRANS-05 | `in_review → approved`: approve | Only actors per PERM-14. | Approving an article in `draft` (not yet submitted for review) → rejected; `approved → approved` (approving again) → rejected. |
| TRANS-06 | `approved → published`: publish immediately | Records the publish time and the publisher. The **first** publish locks the slug. The article appears on the home page/category/ranking/search and at `/articles/{slug}`. | `draft → published` (skipping review) → rejected, even for a reporter; `in_review → published` (not yet approved) → rejected. |
| TRANS-07 | `approved → scheduled`: schedule | The scheduled time is in the future, in JST; the article is not shown to readers before the scheduled time. | Scheduling with a time in the past → rejected at validation; scheduling from `draft`/`in_review` → rejected. |
| TRANS-08 | `scheduled → published`: the scheduled time arrives | The system publishes automatically, with a delay of at most **1 minute (default)**; the publisher is recorded as the person who set the schedule; no duplicate publishing. | Manually publishing a second time after the job has already published → does not create a duplicate record/status; status remains `published` exactly once. |
| TRANS-09 | `scheduled → approved`: cancel the schedule | Only before the scheduled time; the article returns to `approved`, the schedule is deleted. | Cancelling the schedule after the article is already `published` → rejected. |
| TRANS-10 | `approved → draft`: withdraw the article for editing | After withdrawal, it must go through review again from the start before it can be published again. | Editing the content of an `approved` article directly without withdrawing it to `draft` → rejected (except that the withdrawal operation itself is the only valid operation). |
| TRANS-11 | `scheduled → draft`: withdraw the article for editing (cancels the schedule) | The schedule is cancelled at the same time; the article returns to `draft`. | Editing a `scheduled` article directly without withdrawing it → rejected. |
| TRANS-12 | `published → unpublished`: unpublish | Reason is **mandatory**. After unpublishing: the URL returns **404**, the article disappears from lists/ranking/search/sitemap, the server stops issuing signed URLs. An open revision and an unlock window **remain unchanged**. | Unpublishing without a reason → rejected, status remains `published`. Unpublishing a `draft` article → rejected. |
| TRANS-13 | `unpublished → published`: publish again | Keeps the **original publish time** unchanged. | `deleted → published` directly → rejected (must be restored to `draft` first, TRANS-15). |
| TRANS-14 | `unpublished → draft`: edit again | The article returns to `draft` and must go through the review process again when it is to be published again. | — |
| TRANS-15 | `draft → deleted` and `unpublished → deleted`: delete into the holding table | Confirmation is required before deleting. The article is not displayed anywhere except the holding-table screen; the URL returns 404. Writes an audit log. | Deleting directly from `in_review`/`approved`/`scheduled` without first withdrawing to `draft` → rejected. Deleting from `deleted` again → rejected. |
| TRANS-16 | `published → deleted`: admin deletes (automatically unpublishes first) | Only `system-admin`/`admin` (PERM-11); the system automatically unpublishes before moving it into the holding table. | A reporter deleting a `published` article (including their own) → **403 + audit log**. |
| TRANS-17 | `deleted → draft`: restore (within 30 days) | Only `system-admin`/`admin` (PERM-12); restores to `draft`; writes an audit log. | Restoring after more than **30 days** / after physical deletion → rejected (the data no longer exists). |
| TRANS-18 | `deleted → [*]`: physical deletion after 30 days | A job automatically physically deletes the metadata and every HTML file version; images no longer used by any article are also deleted. Writes an audit log. | Physical deletion before the 30-day mark by a normal operation → rejected; only the scheduled job performs it. |
| TRANS-19 | Display rule by status | Only `published` is displayed to readers. Every other status returns **404** to readers and crawlers. | A reader/anonymous accessing a slug in `draft`/`in_review`/`approved`/`scheduled`/`unpublished`/`deleted` and receiving 200 or a preview → P0 defect. |
| TRANS-20 | Slug locking rule | The slug is locked **after the first publish** and cannot be changed anymore (even when `unpublished` and then edited again). | Changing the slug after the first publish → rejected at the server; the old URL still works when the article is `published`. |

### 9.2 Revision lifecycle of a published article

Revision statuses: `rev_draft`, `rev_in_review`, `rev_approved`, `rev_scheduled`. The currently published version is displayed intact until the revision is published; the URL and slug remain unchanged.

| ID | Transition / Rule | Verifiable conditions & results | Typical prohibited transition (must be rejected) |
|---|---|---|---|
| TRANS-21 | `[*] → rev_draft`: create a revision for a `published` article | Only actors per PERM-09. Each article has at most **one** open revision. | Creating a second revision while one revision is open → rejected. Creating a revision for an article not yet `published` → rejected. |
| TRANS-22 | `rev_draft → rev_in_review`: submit the revision for review | Only the article owner / system admin / admin, per the submit-for-review permission. | `rev_approved → rev_in_review` directly → rejected. |
| TRANS-23 | `rev_in_review → rev_draft`: reject (with reason) | Reason is mandatory; the article owner sees the reason; the currently published version does not change. | Rejecting without a reason → rejected, status remains `rev_in_review`. |
| TRANS-24 | `rev_in_review → rev_approved`: approve the revision | Only actors per PERM-14. | Approving a revision in `rev_draft` → rejected. |
| TRANS-25 | `rev_approved → rev_scheduled`: schedule the revision | The time is in the future (JST); the currently published version remains unchanged until the scheduled time. | Scheduling in the past → rejected. |
| TRANS-26 | `rev_scheduled → rev_approved`: cancel the revision's schedule | Only before the scheduled time. | Cancelling the schedule after the revision has already been published → rejected. |
| TRANS-27 | `rev_approved → [*]`: publish the revision immediately | Replaces the displayed content and metadata, keeps the URL/slug, updates the updated-at time, does **not** change the original publish time. The revision is closed. | Publishing a revision in `rev_draft`/`rev_in_review` → rejected. |
| TRANS-28 | `rev_scheduled → [*]`: the time arrives, publish the revision | Automatically replaces the currently displayed version as in TRANS-27; no duplicate publishing. | — |
| TRANS-29 | `rev_draft → [*]`: the article owner cancels the revision | Only when the revision is still in `rev_draft`; the currently published version does not change. | Cancelling a revision already in `rev_in_review`/`rev_approved`/`rev_scheduled` using the article owner's "cancel revision" operation → rejected (it must be withdrawn/rejected per the process). [ASSUMPTION on the scope of cancellation: the original only says "The article owner can cancel a revision while it is still in `rev_draft`" (US-21).] |
| TRANS-30 | Independence rule with respect to unpublish | Unpublishing the original article does **not** affect an open revision or an unlock window: they remain unchanged. | Unpublishing causing an open revision to be lost/closed → defect. |

## 10. Context & technical constraints

| Item | Regulation (original kept unchanged) | Testable consequence |
|---|---|---|
| Article metadata | Stored in a database. The development environment uses **SQLite**. | Tests read lists/statuses from the SQLite DB in the dev environment; tests do not read HTML files. |
| Detailed content | **HTML files** in a **private bucket** on a CDN, read by the server only via short-lived **signed URLs**. The database keeps only the key / path to the file. | Check that the DB does not contain the full HTML text; accessing a file without a signature → 403 (details in US-53, a later part). |
| Images in articles | Placed **publicly** on a CDN. | Images are accessible without a signed URL when the article is displayed. |
| Roles | `system-admin`, `admin`, `reviewer`, `reporter`, `member`; a guest who is not logged in is `anonymous`. | Every AC about permissions must test all relevant roles, not only the "allowed" role. |
| Read plan | Premium is **a plan attached to an account** (status, start date, expiry date), **not a role**. | Changing the plan status in the DB must change read rights on the next request (US-16, US-41/US-47 in a later part). |
| Preview version | The beginning of the article body, of length **min(⌊total characters / 3⌋, 300) characters**. | Mandatory boundary data: total 600 → 200; 900 → 300; 3,000 → 300 (US-40, a later part). |
| Server-side authorization | All permission checks are on the server; hiding UI buttons does not replace server checks. | Every Permission AC must call the API directly (bypassing the UI) and check 403 + audit log. |
| Audit log | Append-only at the database layer; the application's DB account has no permission to edit/delete the log table. | Test in US-14: attempting UPDATE/DELETE using the application's DB account → rejected at the DB layer. |
| Default values | Numbers marked **(default)** are starting values and can be changed by configuration without editing the story. | Test cases use the default values; if the test environment changes the configuration, the changed configuration must be recorded in the test case. |

## 11. Shared reference test data (Part 1)

The tester creates it once and reuses it for every story in Part 1. Sample passwords are for use in the test environment only; they are not real passwords.

| Identifier name | Role / status | Sample password (test) | Notes |
|---|---|---|---|
| `sysadmin1@test.local` | `system-admin`, active | `SysAdmin#1-Test` | The first system admin (may be created by seed). |
| `sysadmin2@test.local` | `system-admin`, active | `SysAdmin#2-Test` | The second system admin, used for the "not the last system admin" test. |
| `admin1@test.local` | `admin`, active | `Admin#1-Test` | The main admin for Epic 2. |
| `admin2@test.local` | `admin`, active | `Admin#2-Test` | The "other" admin, used to test PERM-20. |
| `reviewer1@test.local` | `reviewer`, active | `Reviewer#1-Test` | |
| `reporter1@test.local` | `reporter`, active | `Reporter#1-Test` | Owner of `article_r1_published`, `article_r1_draft`. |
| `reporter2@test.local` | `reporter`, active | `Reporter#2-Test` | Owner of `article_r2_draft` (the "someone else's article" for reporter1). |
| `member_free@test.local` | `member`, no plan yet | `Member#Free-Test` | |
| `member_pending@test.local` | `member`, plan **pending confirmation** | `Member#Pending-Test` | Has submitted a monthly plan request (US-06). |
| `member_active@test.local` | `member`, plan **currently in effect** | `Member#Active-Test` | Monthly plan, starts 2026-11-01, expires 2026-12-01 [fixed sample dates for testing; adjust to the test run date so it is still "currently in effect"]. |
| `member_expiring@test.local` | `member`, plan in effect, exactly **7 days** left until expiry | `Member#Expiring-Test` | Used for the renewal-reminder boundary in US-05. |
| `member_expired@test.local` | `member`, plan **already expired** | `Member#Expired-Test` | Sample expiry date: 2026-10-31. |
| `member_cancelled@test.local` | `member`, plan **cancelled** | `Member#Cancelled-Test` | Sample cancellation date: 2026-11-10. |
| `member_locked@test.local` | `member`, account **locked** | `Member#Locked-Test` | Used for US-01 (locked account) and US-13 (filtering by status). |
| `article_old_published` | `published` article, original publish date **2026-10-15** | — | Before `member_expired`'s expiry date → an expired member reads it in full (section 7.2). |
| `article_new_published` | `published` article, original publish date **2026-11-20** | — | After `member_expired`'s expiry date → an expired member sees only the preview. |
| `article_r1_draft` | `draft` article, owner = reporter1 | — | |
| `article_r1_published` | `published` article, owner = reporter1 | — | |
| `article_r2_draft` | `draft` article, owner = reporter2 | — | Someone else's article with respect to reporter1. |

---
# Epic 1 — Authentication & Accounts

## US-01 · Login

### US-01 · Login
**As** a user who already has an account, **I want** to log in with my email and password, **so that** I can use the permissions of my role and plan.

**Priority:** P0 — if login is impossible, no role/plan-based permission can be used at all; an error here is also a direct security risk | **Depends on:** US-15 (first account), US-03 (member self-registration)

**Preconditions:**
- The target account exists, is active (not administratively locked), and has a password set.
- The user is in the anonymous state (no valid session), except for the AC that checks an existing session.

**Reference test data:**
- `member_active@test.local` / `Member#Active-Test` (correct).
- Sample wrong password: `Wrong#Pass-1`. Sample non-existent email: `not-exist@test.local`.
- Sample destination pages before login: `/articles/article_old_published` (article page) and a page with no "previous page" (opening `/login` directly).

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-01.01 | Successful login from a previous page returns to exactly that page | Given: anonymous is on the article page `/articles/…` and then goes to `/login`<br>When: enter the correct email + password and submit<br>Then: redirected back to exactly the previous page | `member_active@test.local` / correct password | HTTP: login succeeds (redirect); UI: final URL = the previous page's URL; header shows the logged-in state (name/email or avatar) | Positive | TC-01.01 |
| AC-01.02 | Successful login with no previous page goes to the home page | Given: anonymous opens `/login` directly<br>When: log in correctly<br>Then: redirected to the home page | As AC-01.01 | UI: final URL = `/`; header shows logged in | Positive | TC-01.02 |
| AC-01.03 | Wrong password: generic message, does not reveal which field is wrong | Given: the account exists<br>When: enter the correct email, wrong password<br>Then: rejected with a generic message | Wrong password, 1st attempt | UI: generic error message (does not say "wrong password"); remains on the login page; no session is created (header still anonymous); audit log contains a "login failed" event | Negative | TC-01.03 |
| AC-01.04 | Wrong email (non-existent email): message **identical** to AC-01.03 | Given: use a non-existent email<br>When: submit login<br>Then: rejected with the same message, in the same form as a wrong password | `not-exist@test.local` / any password | UI: message text and display position identical to AC-01.03 (compare text); no session is created; response time does not differ systematically to a degree that allows probing whether the email exists [ASSUMPTION on timing checks: the source only requires a generic message; a timing testcase applies only if the project has a separate anti-timing-attack requirement] | Security | TC-01.04 |
| AC-01.05 | Failed attempts 1–4: not yet locked, can still log in correctly immediately afterwards | Given: the account has no failed attempts in the 15-minute window<br>When: enter the wrong password 4 times in a row and then log in correctly<br>Then: the correct attempt succeeds, the failure counter is reset [ASSUMPTION: the source does not state clearly whether the counter resets after a successful login; assumed to reset — needs confirmation] | Number of failed attempts: 1, 2, 3, 4 | After each failed attempt: generic message as in AC-01.03, account not yet temporarily locked; the 5th attempt (correct password): login succeeds | Boundary | TC-01.05a, TC-01.05b |
| AC-01.06 | 5th failed attempt within 15 minutes: login temporarily locked for 15 minutes | Given: already failed 4 times within the same 15-minute window (default)<br>When: enter the wrong password for the 5th time<br>Then: the account's login is temporarily locked for 15 minutes | Threshold: **5 attempts / 15 minutes (default)**; lock **15 minutes** | UI/API: message that the account is temporarily locked (or a generic message with the duration — one wording must be agreed and recorded in the testcase); audit log contains the 5th "login failed" and "login temporarily locked"; DB: the account's temporary-lock field is set with lock expiry time = time of the 5th attempt + 15 minutes | Boundary | TC-01.06 |
| AC-01.07 | During the temporary lock, login with the **correct** password is still blocked | Given: the account is within the 15-minute temporary lock (AC-01.06)<br>When: enter the correct email + correct password<br>Then: still rejected | Correct password, at minute 1 and minute 14 of the lock period | No session is created; remains on the login page; the lock period is not extended further [ASSUMPTION: the source does not say whether an attempt during the lock accumulates/extends the lock; assumed not to extend] | Security | TC-01.07 |
| AC-01.08 | After the 15-minute temporary lock expires, correct login works again | Given: the temporary lock expiry time has passed<br>When: log in correctly<br>Then: succeeds | Check time: immediately after the lock expiry point (minute 15 + ε) | Login succeeds as in AC-01.01; the failure counter starts again from 0 | Boundary | TC-01.08 |
| AC-01.09 | Attempt limit per IP is independent of the limit per account | Given: one IP address makes many failed login attempts against **many different accounts**<br>When: the number of attempts from that IP exceeds the system's IP limit<br>Then: subsequent attempts from that IP are limited (rejected/slowed down) even though the target account is not yet locked per account | The source **does not give a number** for the IP limit — the testcase records the test environment's actual configuration value here before running; do not invent a number | API/UI: an attempt exceeding the IP limit is rejected; a correct login from a different IP (clean IP) into the same account still succeeds if the account is not locked per account; audit log records the rate-limited event | Security | TC-01.09 |
| AC-01.10 | Selecting "次回から自動的にログインする": session kept for 30 days | Given: on the login form<br>When: tick the "次回から自動的にログインする" option and log in correctly, then close and reopen the browser<br>Then: still logged in | Session duration: **30 days (default)** | Cookie/session: the session cookie is a persistent cookie with a corresponding 30-day expiry; reopening the browser: header still shows logged in; check near the 30-day mark using the project's time-testing mechanism | Positive | TC-01.10 |
| AC-01.11 | Not selecting remember-me: session ends when the browser is closed | Given: on the login form, do **not** tick remember-me<br>When: log in correctly, close the entire browser, reopen it<br>Then: logged out | — | Cookie is a session cookie (no persistent expiry); on reopening: the user is anonymous, pages requiring login redirect to `/login` | Negative | TC-01.11 |
| AC-01.12 | A locked account (administratively locked) cannot log in | Given: `member_locked@test.local` has been locked by an admin<br>When: log in with the correct email + correct password<br>Then: rejected | Locked account, correct password | No session is created; message states the account is locked/cannot log in (does not reveal whether the password is correct or wrong); audit log records login failed | Security | TC-01.12 |
| AC-01.13 | Passwords are stored as hashes, never stored as plaintext | Given: permission to inspect the DB in the test environment<br>When: read the user record of `member_active@test.local`<br>Then: the password field is a hash, does not contain plaintext | Compare with `Member#Active-Test` | DB: the stored value is not equal to and does not contain the original password string; correct login still authenticates (the hash can be checked by the system's verify mechanism) | Security | TC-01.13 |
| AC-01.14 | No MFA is required at this stage, including for admin/system admin | Given: log in as `admin1@test.local` and `sysadmin1@test.local`<br>When: enter the correct email + password<br>Then: go straight into the system, no MFA/OTP step appears | Applies to all roles, including `admin` and `system-admin` | UI: no second-factor code entry screen; session is created immediately after the password step | Positive | TC-01.14 |
| AC-01.15 | Failed logins outside the 15-minute window do not accumulate towards a lock | Given: already failed 4 times, then wait past the 15-minute window<br>When: fail 1 more time<br>Then: not yet temporarily locked (the new window's counter = 1) | Window: **15 minutes (default)**; total scattered failures: 5 times but not in the same window | The scattered 5th failure gives the generic message as in AC-01.03, no temporary-lock state appears; correct login immediately afterwards succeeds [how "5 times in 15 minutes" is interpreted as a sliding/fixed window must be agreed during implementation and recorded in the testcase] | Boundary | TC-01.15 |

## US-02 · Logout

### US-02 · Logout
**As** a logged-in user, **I want** to log out, **so that** I can end the session on a shared device.

**Priority:** P0 — a session not invalidated on the server is a security hole on shared devices | **Depends on:** US-01

**Preconditions:**
- The user has logged in successfully and has a valid session on the server.

**Reference test data:**
- `member_active@test.local` logged in; a sample URL of a page requiring login (e.g. one's own plan page US-05 or the saved articles list).

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-02.01 | Successful logout via the interface | Given: logged in<br>When: click logout<br>Then: the session ends and the user becomes anonymous | — | UI: header returns to the not-logged-in state; navigation follows the design (home page or login page — agree on one place and record it in the testcase) | Positive | TC-02.01 |
| AC-02.02 | The session is invalidated **on the server**, not just by deleting the cookie | Given: logged in, record the current session identifier/cookie<br>When: log out, then reuse the old cookie/session to call an API requiring login<br>Then: the server rejects the old session | Old cookie copied before logout | API: returns 401 (not authenticated) [the specific code follows the project's API standard, consistent with PERM-04]; the old session cannot restore the logged-in state | Security | TC-02.02 |
| AC-02.03 | After logout, accessing a page requiring login is treated as anonymous | Given: just logged out<br>When: open one's own plan page / a member-only page<br>Then: redirected to login or only anonymous content is shown | Sample URL: the US-05 page | UI: redirect to `/login` (or a message requiring login); no personal data from the previous session is displayed | Negative | TC-02.03 |
| AC-02.04 | After logout, reading rights revert to the preview version | Given: `member_active` has just logged out<br>When: open `article_old_published`<br>Then: only the preview version is shown, as anonymous (PERM-03) | Published article | Locked content does not appear in the response; there is a blur overlay + an invitation to log in/register | Permission | TC-02.04 |
| AC-02.05 | The browser Back button does not redisplay a private page after logout | Given: just logged out from a private page that was loaded<br>When: click Back<br>Then: private content cannot be viewed from the page cache | — | The private page is reloaded and redirected to login, or displayed in the anonymous state; no plan/account data is exposed [the degree depends on the project's cache headers — record the actual headers in the testcase] | Security | TC-02.05 |
| AC-02.06 | Logging out when the session has already expired causes no error | Given: the session has expired on the server but the browser still has the cookie<br>When: click logout<br>Then: ends smoothly, becomes anonymous | Expired session (session cookie after browser closed / remember-me over 30 days) | No 500 error; UI is in the anonymous state | Negative | TC-02.06 |

## US-03 · Account Registration

### US-03 · Account Registration
**As** an anonymous user, **I want** to create an account with an email and password, **so that** I can subscribe to a plan and save articles.

**Priority:** P0 — the only entry point for members; a wrong initial role/plan status will make all subsequent reading permissions wrong | **Depends on:** US-04 (email/link mechanism), US-06 (submitting a plan request after email verification)

**Preconditions:**
- The user is anonymous.
- The system can send verification emails in the test environment (the test mailbox captures the emails).

**Reference test data:**
- Sample new email: `newmember@test.local` / sample password `NewMember#1-Test`.
- Sample already-existing email: `member_active@test.local`.

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-03.01 | Successful registration creates a `member` account with no plan | Given: anonymous, the email does not yet exist<br>When: register with a valid email + password<br>Then: the account is created with the role `member` and no plan | `newmember@test.local` | DB: the new user has role = `member`, plan status = "none"; UI: message that registration has been received / guidance to verify the email | Positive | TC-03.01 |
| AC-03.02 | A new account that has not verified its email cannot yet submit a plan request | Given: just registered, has not clicked the email verification link<br>When: try to submit a premium plan request (US-06)<br>Then: blocked with guidance to verify the email first | Account in the email-not-verified state | API/UI: the US-06 action is rejected; DB: no plan request is created | Negative | TC-03.02 |
| AC-03.03 | Successful email verification makes the account able to use basic member permissions | Given: registered and received the verification email<br>When: click the verification link in the email<br>Then: the email is marked as verified | Link in the test mailbox of `newmember@test.local` | DB: email-verified flag = true; can log in (US-01); can submit a plan request (US-06) | Positive | TC-03.03 |
| AC-03.04 | Email is unique: registering with a duplicate email does not create a second account | Given: `member_active@test.local` already exists<br>When: anonymous registers again with exactly that email<br>Then: no additional account is created | Duplicate email, password different from the original password | DB: still only 1 user with that email; the original account's password/role/plan are unchanged | Negative | TC-03.04 |
| AC-03.05 | The message when the email already exists does not help probe emails | Given: register once with an existing email and once with a non-existent email<br>When: compare the two responses<br>Then: the same message, the same guidance to check the mailbox | Two emails: `member_active@test.local` and `brand-new@test.local` | UI/email: the notification text shown to the registrant is the same in both cases; no sentence confirms whether the email already exists or not | Security | TC-03.05 |
| AC-03.06 | Email already exists: the original account owner receives guidance via their mailbox (if the system sends a notification email) | Given: someone registers with a duplicate `member_active@test.local`<br>When: check the account owner's mailbox<br>Then: receives appropriate guidance email (e.g. a reminder to log in / forgot password) that the duplicate registrant does not receive | [ASSUMPTION about the content of the email to the account owner: the source only settles on "the same message, guidance to check the mailbox"; details of who receives which email need confirmation during implementation] | The test mailbox of `member_active` contains a related email; the original account is not password-changed/locked by the duplicate registration | Security | TC-03.06 |
| AC-03.07 | The registration password is stored as a hash as in US-01 | Given: registration succeeded<br>When: read the DB<br>Then: the password is stored as a hash, not plaintext | As AC-01.13 | DB does not contain the original password string | Security | TC-03.07 |
| AC-03.08 | A logged-in user does not use the registration form to create a new account within the same session | Given: logged in as `member_active`<br>When: open the registration page and submit a new email<br>Then: blocked or required to log out first [ASSUMPTION: the source does not specify this case; the behaviour must be agreed during implementation] | — | No new account is silently created attached to the current session; the testcase records the agreed behaviour | Negative | TC-03.08 |
| AC-03.09 | A malformed email is rejected at validation | Given: anonymous<br>When: register with a malformed email (missing `@`, missing domain)<br>Then: rejected, no account is created, no verification email is sent | Samples: `not-an-email`, `a@`, `@test.local` | UI: validation error on the email field; DB: no new user; mailbox: no verification email | Negative | TC-03.09 |
| AC-03.10 | The role of a self-registered account cannot be elevated via a request parameter | Given: anonymous calls the registration API directly<br>When: include a role parameter `admin`/`system-admin` in the request<br>Then: the account is still created with the role `member` (or the request is rejected) | Injected role parameter | DB: role = `member`; if the API returns an error then no user is created; audit log records it if the system logs the event rejected for lack of permission | Security | TC-03.10 |


## US-04 · Change Password / Forgot Password

### US-04 · Change Password / Forgot Password
**As** a user who already has an account, **I want** to change or recover my password, **so that** I can protect and restore access.

**Priority:** P0 — the account recovery flow is a classic attack point; getting it wrong means losing the account or leaking email information | **Depends on:** US-01, US-03

**Preconditions:**
- The target account exists and has verified its email (except for the AC that checks a non-existent email).
- The test mailbox captures the email containing the reset link.

**Reference test data:**
- `member_active@test.local`, current password `Member#Active-Test`, sample new password `Member#New-Test-2`.
- Non-existent email: `not-exist@test.local`.
- Two sample sessions: session A (browser 1) and session B (browser 2) both logged into the same account.

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-04.01 | The forgot-password page always shows the same message whether the email exists or not | Given: on the forgot-password page<br>When: submit once with an existing email, once with a non-existent email<br>Then: both times show the same message | `member_active@test.local` vs `not-exist@test.local` | UI: message text, position and form are identical; no sentence confirms whether the email has/does not have an account | Security | TC-04.01 |
| AC-04.02 | Existing email: receives a password reset link | Given: submit forgot password with an existing email<br>When: check the mailbox<br>Then: there is an email containing a reset link | — | The test mailbox contains exactly the reset email sent to `member_active@test.local`; the non-existent email (AC-04.01) generates no email to any mailbox | Positive | TC-04.02 |
| AC-04.03 | A reset link still valid within 60 minutes can be used | Given: just received a reset link<br>When: open the link and set a new password within the time limit<br>Then: reset succeeds | Link duration: **60 minutes (default)**; check at minute 59 | UI: reset success message; login with the new password succeeds, the old password fails | Boundary | TC-04.03 |
| AC-04.04 | A reset link past 60 minutes is rejected | Given: the link is past its expiry<br>When: open the link and submit a new password<br>Then: rejected with a message that the link has expired/is invalid | Check at minute 61 (using the time-testing mechanism) | Password is not changed: login with the old password still succeeds, the password just attempted cannot be used | Boundary | TC-04.04 |
| AC-04.05 | A reset link can be used only **once** | Given: the reset link has been used successfully once<br>When: open exactly that link again and submit<br>Then: rejected | Reuse the original token/link | Password is not changed a second time; message that the link has been used/has expired | Security | TC-04.05 |
| AC-04.06 | Requesting a new link invalidates the old link [ASSUMPTION] | Given: requested reset link 1, not yet used<br>When: request reset link 2 for the same account and then try to use link 1<br>Then: link 1 is rejected, link 2 can be used | [ASSUMPTION: the source does not state clearly about multiple simultaneous links; assumed only the newest link remains valid — needs confirmation] | Link 1: rejected; Link 2: reset succeeds | Security | TC-04.06 |
| AC-04.07 | After a password reset: all **other** sessions are invalidated | Given: the account is logged in on session A and session B<br>When: reset the password via the link (from session A or outside a session)<br>Then: session B is invalidated immediately | Two independent sessions | API using session B: returns 401; session B opening a private page → redirected to login; logging in again with the new password succeeds | Security | TC-04.07 |
| AC-04.08 | Changing the password while logged in: must enter the current password correctly | Given: logged in, on the change-password page<br>When: enter a wrong current password + a new password<br>Then: rejected, password unchanged | Wrong current password | UI: error on the current password field; log out and then log in with the old password still succeeds | Negative | TC-04.08 |
| AC-04.09 | Successful password change while logged in: all other sessions are invalidated | Given: logged in on session A and session B<br>When: change the password successfully on session A<br>Then: session B is invalidated; session A continues to work [ASSUMPTION: the source says "all other sessions are invalidated" — the session performing the change is kept; needs confirmation] | New password `Member#New-Test-2` | Session B: 401 / redirected to login; Session A: can still view private pages; new login with the old password fails, with the new password succeeds | Security | TC-04.09 |
| AC-04.10 | The new password is stored as a hash, not plaintext | Given: change/reset succeeded<br>When: read the DB<br>Then: only the hash of the new password exists | As AC-01.13 | DB does not contain the new password in plaintext | Security | TC-04.10 |
| AC-04.11 | A locked account can still request a link but cannot use the link to bypass the lock [ASSUMPTION] | Given: `member_locked@test.local` is administratively locked<br>When: go through the entire password reset flow and then try to log in<br>Then: still cannot log in until unlocked | [ASSUMPTION: the source does not specify the interaction between "locked" and password reset; assumed a reset does not automatically unlock] | After the reset: login is still rejected as in AC-01.12 | Security | TC-04.11 |
| AC-04.12 | An admin sending a reset link to someone else is recorded in the audit log | Given: an admin performs "send password reset link" for an account (US-11/US-12)<br>When: check the audit log<br>Then: there is a record of the reset-link-sending event | Actor: `admin1@test.local`; subject: `member_active@test.local` | Audit log (US-14): actor, time, action "send password reset link", subject, successful result | Positive | TC-04.12 |

## US-05 · View My Plan Status

### US-05 · View My Plan Status
**As** a member, **I want** to view my plan cycle, start date and expiry date, **so that** I know when I need to renew.

**Priority:** P1 — displaying wrong plan information causes complaints but does not by itself grant wrong permissions (reading rights are checked on the server per US-16) | **Depends on:** US-01, US-06, US-16

**Preconditions:**
- The member is logged in and has verified their email.
- The plan data of the sample actors has been activated/set up by an admin per section 11.

**Reference test data:**
- `member_free` (no plan yet), `member_pending` (awaiting confirmation), `member_active` (active, monthly, 2026-11-01 → 2026-12-01), `member_expiring` (exactly 7 days remaining), `member_expired` (expired 2026-10-31), `member_cancelled` (cancelled on 2026-11-10).

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-05.01 | A member with an active plan sees all of: cycle, start date, expiry date, status | Given: log in as `member_active`<br>When: open my plan status page<br>Then: all 4 pieces of information are displayed | Cycle: monthly; start 2026-11-01; expiry 2026-12-01; status: active | UI: the 4 values match the DB; status is displayed with the correct label "active" | Positive | TC-05.01 |
| AC-05.02 | A yearly plan displays the cycle "yearly" and expiry date = start + 1 year | Given: a member has an activated yearly plan (created via US-16)<br>When: open the plan page<br>Then: the cycle is displayed as yearly, the dates match the DB | Start and expiry taken from the corresponding US-16 record | UI matches the DB; does not display "monthly" | Positive | TC-05.02 |
| AC-05.03 | A member with no plan sees the status "no plan" and an invitation to subscribe | Given: log in as `member_free`<br>When: open the plan page<br>Then: no cycle/dates, with guidance to subscribe to a plan | — | UI: no fake start/expiry dates are displayed; there is a link to US-06 (`/subscribe` or equivalent) | Negative | TC-05.03 |
| AC-05.04 | A plan awaiting confirmation displays the status "awaiting confirmation" | Given: log in as `member_pending`<br>When: open the plan page<br>Then: the status is awaiting confirmation, with payment guidance as when the request was submitted (US-06) | — | UI: correct status label; expiry date is not displayed as for an active plan (start/expiry dates do not yet exist or are clearly marked as not yet activated) | Positive | TC-05.04 |
| AC-05.05 | An expired plan displays the status "expired" and a past expiry date | Given: log in as `member_expired`<br>When: open the plan page<br>Then: status expired, with an invitation to **renew** | Expiry: 2026-10-31 | UI: label "expired"; invitation to renew (not an invitation to register anew) | Positive | TC-05.05 |
| AC-05.06 | A cancelled plan displays the status "cancelled" | Given: log in as `member_cancelled`<br>When: open the plan page<br>Then: status cancelled | Cancellation date: 2026-11-10 | UI: label "cancelled"; related dates match the DB | Positive | TC-05.06 |
| AC-05.07 | Exactly 7 days remaining: a renewal reminder is displayed on the site | Given: log in as `member_expiring` (exactly 7 days remaining)<br>When: open the home page / plan page<br>Then: see a renewal reminder | Reminder threshold: **≤ 7 days (default)**; boundary: exactly 7 days remaining | UI: a renewal reminder banner/notification appears on the site (not only within the plan page) | Boundary | TC-05.07 |
| AC-05.08 | 8 days remaining: renewal reminder is **not yet** displayed | Given: a member has a plan with 8 days remaining until expiry (adjust the test data)<br>When: open the home page / plan page<br>Then: no renewal reminder is seen | Upper boundary: 8 days | UI: no renewal reminder banner | Boundary | TC-05.08 |
| AC-05.09 | One can view only one's own plan; anonymous and others cannot view it | Given: anonymous or another member<br>When: open the plan page URL of `member_active`<br>Then: anonymous is redirected to login; another member sees only their own plan (does not see `member_active`'s data) | — | UI/API: another person's cycle/dates are not exposed; calling the API directly without rights → 403 + audit log if the endpoint belongs to the administration group, or only returns the actor's own data (agree on one behaviour and record it in the testcase) | Permission | TC-05.09 |

## US-06 · Submit a Premium Plan Request

### US-06 · Submit a Premium Plan Request
**As** a member, **I want** to choose an individual plan by month or by year and submit a request, **so that** I can be activated for full reading rights.

**Priority:** P0 — it is the input to all plan revenue and premium rights; creating a wrong request/status will make reading rights wrong | **Depends on:** US-03 (must verify email first), US-16 (admin activation)

**Preconditions:**
- The member is logged in, has verified their email, has no pending request and no active plan (except for the ACs that check those states).

**Reference test data:**
- `member_free@test.local` (eligible to submit), `member_pending@test.local` (already has 1 pending request — monthly plan), `member_active@test.local` (currently has an active plan).

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-06.01 | Successful submission of a monthly plan request: the plan enters the status "awaiting confirmation" | Given: `member_free` has verified their email, has no pending request<br>When: choose the monthly cycle and submit the request<br>Then: the request is created in the awaiting-confirmation status | Cycle: monthly | DB: 1 request/plan for the account, status = awaiting confirmation, cycle = monthly; UI: message that submission succeeded | Positive | TC-06.01 |
| AC-06.02 | Successful submission of a yearly plan request similarly, cycle recorded as yearly | Given: as AC-06.01 (a separate test account with no pending request)<br>When: choose the yearly cycle and submit<br>Then: a request awaiting confirmation with the yearly cycle | Cycle: yearly | DB: cycle = yearly; UI matches the choice | Positive | TC-06.02 |
| AC-06.03 | Only the individual plan (電子版スタンダード) exists, with monthly or yearly cycle | Given: on the plan selection page<br>When: view the options<br>Then: only the individual plan with 2 cycles, monthly/yearly | Out of scope: the 無料会員 plan and 法人・チームプラン | UI: no 無料会員 option, no 法人・チームプラン; calling the API to submit a request with a cycle/plan type outside the list → rejected at validation | Negative | TC-06.03 |
| AC-06.04 | After submitting: payment guidance provided by operations is displayed | Given: just submitted a request successfully<br>When: view the result screen / plan page<br>Then: see payment guidance (content provided by operations) and the awaiting-confirmation status | Guidance content taken from the test environment's operations configuration | UI: displays exactly the configured guidance content; no online payment step/payment gateway appears | Positive | TC-06.04 |
| AC-06.05 | No payment gateway integration: no online money-collection action in the flow | Given: throughout the entire US-06 flow<br>When: check the steps<br>Then: no card form, no redirect to a payment gateway | — | UI/API: no payment transaction arises; the plan status changes to "active" only when an admin activates it (US-16) | Negative | TC-06.05 |
| AC-06.06 | While awaiting confirmation: the member reads only the preview version | Given: `member_pending` has a pending request<br>When: open `article_old_published` and `article_new_published`<br>Then: both display only the preview version (PERM-03) | Plan awaiting confirmation | Locked content is not in the response; reading rights are the same as a member with no plan | Permission | TC-06.06 |
| AC-06.07 | Each account has at most **one** pending request: submitting a second request is blocked | Given: `member_pending` already has 1 pending request<br>When: submit one more request (monthly or yearly)<br>Then: rejected | Second request, even with a changed cycle | DB: still only 1 pending request; UI: message that a pending request already exists | Boundary | TC-06.07 |
| AC-06.08 | Without email verification, a request cannot be submitted | Given: a new account that has not verified its email (AC-03.02)<br>When: submit a plan request<br>Then: blocked with guidance to verify the email | — | DB: no request is created; UI guides to verify first | Negative | TC-06.08 |
| AC-06.09 | Anonymous cannot submit a plan request | Given: anonymous<br>When: open the plan page / call the request-submission API<br>Then: redirected to login / rejected | — | UI: redirect `/login`; direct API: rejected (401/403 per the project standard) and no request is created | Permission | TC-06.09 |
| AC-06.10 | A member with an active plan submits a new request: blocked or understood as a renewal request pending processing [ASSUMPTION] | Given: `member_active` currently has an active plan<br>When: submit a new plan request<br>Then: according to the behaviour agreed during implementation | [ASSUMPTION: the source only settles on "each account has at most one pending request" and renewals are done by an admin in US-16; assumed an active member does not create a new request themselves — needs confirmation] | The testcase records the agreed behaviour; in all cases the DB does not have 2 simultaneous pending requests | Negative | TC-06.10 |
| AC-06.11 | Editorial roles do not use the US-06 flow to grant themselves a plan | Given: log in as `reporter1` / `reviewer1`<br>When: call the plan-request-submission API as a member<br>Then: rejected or the flow does not apply to editorial roles (they already read everything per PERM-03) | — | No plan record is created for an editorial account via this flow; if the API rejects: 403 + audit log | Permission | TC-06.11 |

---
# Epic 2 — User Administration

## US-10 · System admin manages all accounts

### US-10 · System admin manages all accounts
**As a** system admin, **I want** to create, edit, lock, delete and change the role of every account, including other admins and system admins, **so that** I have full control over operating the system.

**Priority:** P0 — the highest privilege; an error here means full system takeover or locking out all administration | **Dependencies:** US-14 (audit log), US-15 (first system admin)

**Prerequisites:**
- Signed in as `sysadmin1@test.local`.
- The system currently has at least 2 active system admins (`sysadmin1`, `sysadmin2`), except for the AC that checks the “last system admin” case (using a separate environment/data set with only 1 active system admin).

**Reference test data:**
- Sample subjects: `admin2@test.local`, `reviewer1@test.local`, a sample member; sample new account `created-by-sysadmin@test.local`.

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-10.01 | A system admin can create accounts in every role, including `admin` and `system-admin` | Given: signed in as a system admin<br>When: create, in turn, a reviewer, reporter, member, admin and system admin account<br>Then: all 5 are created successfully with the correct role | A separate new email for each role | DB: 5 new users with the correct roles; audit log has 5 “create account” events | Positive | TC-10.01a, TC-10.01b |
| AC-10.02 | Only a system admin can create (or promote to) `admin` / `system-admin` | Given: signed in as `admin1`<br>When: call the API to create an admin account / promote a member to admin<br>Then: rejected (details in US-12) | Per PERM-20/PERM-21 | API: **403 + audit log**; DB: no new user, the target user's role is unchanged | Permission | TC-10.02 |
| AC-10.03 | A system admin can edit / lock / unlock / delete another `admin` account | Given: `admin2` is active<br>When: the system admin in turn edits the profile, locks, unlocks and deletes `admin2` (using a recreatable secondary admin account)<br>Then: each operation succeeds | — | DB: status/profile changes correctly at each step; when locked, all of `admin2`'s sessions are invalidated immediately (US-17); audit log has all 4 events | Positive | TC-10.03 |
| AC-10.04 | A system admin can act on **another** system admin while at least one system admin remains active | Given: `sysadmin1` and `sysadmin2` are both active<br>When: `sysadmin1` locks (or changes the role of) `sysadmin2`<br>Then: the operation succeeds because `sysadmin1` remains active | Number of active system admins after the operation: 1 | DB: `sysadmin2` is locked/role-changed; `sysadmin2`'s sessions are invalidated; audit log has the corresponding event | Positive | TC-10.04 |
| AC-10.05 | An operation that would bring the number of active system admins to 0 is blocked — self-demotion | Given: the environment has only **one** active system admin, who is the actor themself<br>When: the actor changes their own role down to `admin`<br>Then: blocked | Boundary: current number of active system admins = 1 (PERM-22) | API/UI: rejected with a message that at least one system admin must remain active; DB: role unchanged; audit log records the rejected operation [the specific error code (400/409/403) must be agreed during implementation and recorded in the testcase] | Boundary | TC-10.05 |
| AC-10.06 | The last system admin cannot lock themself | Given: only one system admin remains active<br>When: the actor locks their own account<br>Then: blocked | As AC-10.05 | DB: the account remains active; the current session is not invalidated by this blocked operation | Boundary | TC-10.06 |
| AC-10.07 | The last system admin cannot delete themself | Given: only one system admin remains active<br>When: the actor deletes their own account<br>Then: blocked | As AC-10.05 | DB: the account still exists and is active | Boundary | TC-10.07 |
| AC-10.08 | Deleting/locking another system admin is allowed when the operation still leaves ≥1 active system admin | Given: there are 2 active system admins<br>When: `sysadmin1` deletes `sysadmin2`<br>Then: succeeds | Number remaining after the operation: 1 | DB: `sysadmin2` is deleted following the account deletion process; audit log has the deletion event | Positive | TC-10.08 |
| AC-10.09 | A system admin can perform every operation in the permission matrix | Given: signed in as a system admin<br>When: perform a sample of each group of operations in PERM-06…PERM-23 (create articles, review, publish, manage plans, view the audit log…)<br>Then: no operation returns 403 for lack of permission | Use the sample data in section 11 and the corresponding stories | All sample operations succeed; the details of each operation are checked in its dedicated story | Positive | TC-10.09 |
| AC-10.10 | Every account management operation by a system admin is recorded in the audit log | Given: perform create/edit/lock/unlock/delete/change role<br>When: view the audit log (US-14)<br>Then: there are corresponding records for all of them | 6 types of operation | Audit log: each operation has 1 record with actor = the system admin who performed it, target, result | Positive | TC-10.10 |
| AC-10.11 | Locking/deleting/changing the role of any account immediately invalidates all of that account's sessions | Given: the target user has an active signed-in session<br>When: the system admin locks (or deletes, or changes the role of) the target user<br>Then: the target user's session is invalidated immediately (details in US-17) | Applies also to other admins/system admins | API using the target user's old session: 401; private pages redirect to login | Security | TC-10.11 |

## US-11 · Admin manages editorial and reader accounts

### US-11 · Admin manages editorial and reader accounts
**As an** admin, **I want** to create, edit, lock and delete reviewer, reporter and member accounts, **so that** I can manage the editorial team and readers without needing a system admin.

**Priority:** P0 — the admin privilege boundary is the main line of defence against privilege escalation | **Dependencies:** US-10, US-12, US-14

**Prerequisites:**
- Signed in as `admin1@test.local`.
- At least one account exists in each of the reviewer, reporter and member roles.

**Reference test data:**
- Sample new account: `created-by-admin@test.local`; sample subjects for edit/lock/delete: a recreatable secondary reporter and a recreatable secondary member.

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-11.01 | An admin can fully create/edit/lock/unlock/delete a `reviewer` account | Given: signed in as an admin<br>When: perform the 5 operations on a reviewer account<br>Then: all 5 succeed | Per PERM-17 | DB changes correctly at each step; audit log has all events | Positive | TC-11.01 |
| AC-11.02 | An admin can fully create/edit/lock/unlock/delete a `reporter` account | Given: as AC-11.01 with a reporter<br>When: perform the 5 operations<br>Then: all 5 succeed; locking/deleting a reporter handles articles per US-17 | Per PERM-17 | As AC-11.01; the reporter's sessions are invalidated on lock/delete/role change | Positive | TC-11.02 |
| AC-11.03 | An admin can fully create/edit/lock/unlock/delete a `member` account | Given: as AC-11.01 with a member<br>When: perform the 5 operations<br>Then: all 5 succeed | Per PERM-17 | As AC-11.01 | Positive | TC-11.03 |
| AC-11.04 | An admin cannot assign the `admin` or `system-admin` role when creating an account | Given: signed in as an admin, at the create-account form/API<br>When: select/send the role `admin` or `system-admin`<br>Then: rejected | The two prohibited role values | UI: these two roles are not among the choices (or selecting them produces an error); direct API: **403 + audit log**; DB: no user created | Permission | TC-11.04a, TC-11.04b |
| AC-11.05 | An admin cannot promote another account's role to `admin`/`system-admin` | Given: `member_free` exists<br>When: the admin calls the API to change that member's role to `admin`<br>Then: rejected | — | API: **403 + audit log**; DB: role remains `member` | Permission | TC-11.05 |
| AC-11.06 | An admin cannot change **their own** role | Given: signed in as `admin1`<br>When: call the API to change `admin1`'s own role (up to system-admin or down to another role)<br>Then: rejected | Per PERM-22 | API: **403 + audit log**; DB: role remains `admin` | Permission | TC-11.06 |
| AC-11.07 | An admin cannot set a password directly for someone else | Given: signed in as an admin, open the management page for a member account<br>When: look for a set-password operation / call the API to set a password directly for that user<br>Then: this operation does not exist; a direct API call is rejected | — | UI: no field for entering a new password for someone else; API: rejected (403 or the endpoint does not exist — agree on one and record it in the testcase); the target user's password is unchanged | Security | TC-11.07 |
| AC-11.08 | An admin can only send a password reset link to someone else | Given: as AC-11.07<br>When: use the “send password reset link” operation<br>Then: the link is sent to the target user's email following the US-04 flow | Link valid for **60 minutes (default)**, single use | The target user's mailbox contains the reset email; audit log has a “send password reset link” event (AC-04.12); the admin does not see the new password | Positive | TC-11.08 |
| AC-11.09 | Reviewer/reporter/member calls to the account management API are all rejected | Given: sign in in turn as reviewer, reporter, member<br>When: call the create/edit/lock/delete account APIs<br>Then: every call is rejected | Per PERM-17 | API: **403 + audit log** for each actor; DB unchanged | Permission | TC-11.09 |

## US-12 · Prevent admins from acting on system admins and other admins

### US-12 · Prevent admins from acting on system admins and other admins
**As a** system admin, **I want** admins to be unable to act on system admin accounts or other admin accounts, **so that** administrative accounts cannot be taken over or lost.

**Priority:** P0 — this is the rule against administrative takeover, and it must be tested at the API, not only the UI | **Dependencies:** US-10, US-11, US-14

**Prerequisites:**
- Signed in as `admin1@test.local`.
- `sysadmin1@test.local` and `admin2@test.local` exist and are active.

**Reference test data:**
- Protected subjects: `sysadmin1@test.local`, `admin2@test.local`. Self: `admin1@test.local`.

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-12.01 | An admin can view a system admin account in read-only form | Given: signed in as an admin<br>When: open the list/detail of the `sysadmin1` account<br>Then: basic information can be viewed, with no write operations | Per PERM-19 | UI: no edit/lock/delete/change role/administrative password reset buttons on this account (except for differences already agreed); the displayed data matches the DB | Positive | TC-12.01 |
| AC-12.02 | An admin can view another admin account in read-only form | Given: as AC-12.01 with `admin2`<br>When: open the detail of `admin2`<br>Then: read-only as in AC-12.01 | Per PERM-19/PERM-20 | As AC-12.01 | Positive | TC-12.02 |
| AC-12.03 | Admin edits a system admin account via the API → 403 + audit log | Given: signed in as an admin<br>When: call the API directly to edit `sysadmin1`'s profile<br>Then: rejected | Bypassing the UI (the UI has already hidden the buttons) | API: **403**; DB: `sysadmin1`'s profile unchanged; audit log: an event rejected for lack of permission, actor = `admin1`, target = `sysadmin1` | Permission | TC-12.03 |
| AC-12.04 | Admin locks a system admin account via the API → 403 + audit log | Given: as AC-12.03<br>When: call the API to lock `sysadmin1`<br>Then: rejected | — | API: **403**; `sysadmin1` remains active and their sessions are not invalidated; audit log has the rejected event | Permission | TC-12.04 |
| AC-12.05 | Admin changes the role / changes the password / deletes a system admin account via the API → 403 + audit log | Given: as AC-12.03<br>When: call in turn the 3 APIs for change role, administrative set/change password, and delete on `sysadmin1`<br>Then: all 3 are rejected | 3 separate operations | Each API: **403 + audit log**; DB: `sysadmin1`'s role, password and existence are all unchanged | Permission | TC-12.05a, TC-12.05b |
| AC-12.06 | Admin edits/locks/changes the role of/deletes **another admin** account via the API → 403 + audit log | Given: signed in as `admin1`<br>When: call in turn the write APIs on `admin2`<br>Then: every operation is rejected | 4 operations: edit, lock, change role, delete | Each API: **403 + audit log**; DB: `admin2` unchanged | Permission | TC-12.06a, TC-12.06b |
| AC-12.07 | An admin cannot create an admin account | Given: signed in as an admin<br>When: call the API to create an account with the role `admin`<br>Then: rejected | Partly overlaps AC-11.04, kept separate because this is the original criterion of US-12 | API: **403 + audit log**; DB: no new user | Permission | TC-12.07 |
| AC-12.08 | An admin can still edit their own profile | Given: signed in as `admin1`<br>When: edit a profile field of their own (for example display name)<br>Then: succeeds | Profile fields only, not including role/locked status | DB: profile updated; audit log has an edit-account event with target = the actor themself | Positive | TC-12.08 |
| AC-12.09 | An admin can still change their own password | Given: signed in as `admin1`<br>When: change the password following the US-04 flow (entering the current password correctly)<br>Then: succeeds, and the admin's other sessions are invalidated | Per AC-04.09 | Signing in with the new password succeeds; the old password fails | Positive | TC-12.09 |
| AC-12.10 | Admin locks/deletes/changes the role of themself via the administrative API → rejected | Given: signed in as `admin1`<br>When: call the lock, delete and change role APIs on `admin1` themself<br>Then: rejected | Per PERM-20/PERM-22 | Each API: **403 + audit log**; the account remains an active `admin` | Permission | TC-12.10 |

## US-13 · User list & search

### US-13 · User list & search
**As an** admin or system admin, **I want** to view the user list, filter by role, account status and plan status, and search by email or name, **so that** I can quickly find the account that needs handling.

**Priority:** P1 — an everyday operations tool; wrong filtering/search slows handling but does not grant wrong permissions | **Dependencies:** US-11, US-12 (admins only see administrative accounts in read-only form)

**Prerequisites:**
- Signed in as `admin1` (and repeat the main ACs as `sysadmin1`).
- The sample data set in section 11 already has everything: 6 roles/account statuses (active/locked) and 5 plan statuses (none / pending confirmation / active / expired / cancelled).

**Reference test data:**
- All actors in section 11; `member_locked@test.local` for the “locked” filter.

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-13.01 | The user list is displayed and paginated | Given: the total number of users is larger than one page size<br>When: open the list and move between pages<br>Then: each page has no more than the page size, and moving between pages does not duplicate/omit users | Page size taken from the project's actual configuration and recorded in the testcase (the original gives no number) | UI/API: the total record count matches the DB; the union of the pages = all users, the intersection is empty | Positive | TC-13.01 |
| AC-13.02 | Filtering by each role returns only that role | Given: at the list<br>When: filter in turn by role = system-admin, admin, reviewer, reporter, member<br>Then: each time the result contains only the selected role | 5 separate filters | Every row in the result has the correct role; counts match the corresponding DB query | Positive | TC-13.02a, TC-13.02b |
| AC-13.03 | Filter by account status: active / locked | Given: there are both active users and the locked `member_locked`<br>When: filter by each status in turn<br>Then: the results match the status | The 2 original statuses: active, locked | The “locked” filter contains `member_locked` and does not contain active users; vice versa for the “active” filter | Positive | TC-13.03 |
| AC-13.04 | Filtering by each plan status returns the corresponding group of members | Given: the sample data has all 5 plan statuses<br>When: filter in turn by none / pending confirmation / active / expired / cancelled<br>Then: each time only members in that plan status are returned | 5 statuses: `member_free`, `member_pending`, `member_active`, `member_expired`, `member_cancelled` | Each result contains exactly the corresponding sample actor and does not contain actors in other plan statuses | Positive | TC-13.04a, TC-13.04b |
| AC-13.05 | Combining multiple filters at once gives the intersection of the conditions | Given: at the list<br>When: filter role = member + plan status = active + account status = active<br>Then: the result satisfies all 3 conditions | Example: the intersection contains `member_active` | Every row satisfies all 3; changing one condition to a value with no data → a valid empty list, no error | Positive | TC-13.05 |
| AC-13.06 | Search by email: exact match and partial match [ASSUMPTION about partial matching] | Given: at the list<br>When: search by a full email, then by a fragment of an email<br>Then: the correct account is found | [ASSUMPTION: the original says “search by email or name” but does not say exact or partial matching; it is assumed that partial matching (substring) is supported, case-insensitive — needs confirmation] | Full email: exactly 1 result; substring fragment: the result includes every email containing that fragment per the assumption | Positive | TC-13.06 |
| AC-13.07 | Search by display name | Given: `reporter1`'s display name is known<br>When: search by that name<br>Then: the result contains `reporter1` | — | The result matches the DB query by name | Positive | TC-13.07 |
| AC-13.08 | Search with no results: displays an empty list, no error | Given: at the list<br>When: search for a string that certainly does not exist<br>Then: an empty list with a not-found message | Sample string: `zzz-not-exist-123` | UI: a clear empty state; API: 200 with an empty list (not 500) | Negative | TC-13.08 |
| AC-13.09 | Reviewer/reporter/member/anonymous cannot view the user list | Given: sign in in turn as the roles that are not admin/system admin, and as anonymous<br>When: open the list page / call the list API<br>Then: rejected | Per PERM-17/PERM-19 | UI: cannot enter the page; API: **403 + audit log**; anonymous: redirect to login / 401-403 per the project standard | Permission | TC-13.09 |
| AC-13.10 | Admin views the list: system admin/other admin accounts appear in read-only form | Given: signed in as `admin1`<br>When: view the list containing `sysadmin1` and `admin2`<br>Then: these two accounts are displayed but have no write operations (linked to US-12) | Per PERM-19 | UI: no write buttons on those two rows; the reviewer/reporter/member rows have all the operations of US-11 | Permission | TC-13.10 |


## US-14 · Audit log

### US-14 · Audit log
**As a** system admin or admin, **I want** to view the history of administrative, editorial and security operations, **so that** I can trace what happened when there is an incident.

**Priority:** P0 — the audit log is the only tracing evidence; a missing log for a security/permission event is a serious defect | **Dependencies:** Every story with a write operation (US-01, US-04, US-10–US-13, US-16, US-17 and the article/plan epics in later parts)

**Prerequisites:**
- At least one event has already occurred in each group: account, plan, article, security.
- Permission to inspect the database layer in the test environment for the append-only AC.

**Reference test data:**
- Actors viewing the log: `sysadmin1@test.local`, `admin1@test.local`. Prohibited actor: `reviewer1@test.local`.
- Sample events: admin locks `member_locked` (account), admin activates a plan for `member_pending` (plan), one failed sign-in (security), one unauthorised API call by an admin on a system admin (rejected).

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-14.01 | Each log record includes in full: the actor, the time, the action, the target, the result, and a note/reason if any | Given: the sample events exist<br>When: open the details of the records<br>Then: each record has all 6 components | Result consists only of: success / rejected | UI/API/DB: no sample record is missing actor, timestamp, action, target or result; records for article rejection/plan cancellation have the reason in the note field | Positive | TC-14.01 |
| AC-14.02 | Account events are recorded in all 7 types | Given: perform in turn create, edit, lock, unlock, delete, change role, send password reset link<br>When: check the log<br>Then: all 7 types of event are present, each type with at least 1 record with the correct actor/target | 7 types per the original | The audit log matches the list of operations performed, with no type missing | Positive | TC-14.02a, TC-14.02b |
| AC-14.03 | Plan events are recorded in all 4 types | Given: in turn activate, renew, cancel a plan (US-16) and let one plan expire automatically<br>When: check the log<br>Then: all 4 types of plan event are present | 4 types: activation, renewal, cancellation, automatic expiry | The automatic expiry event records the actor as the system/job [how the actor is recorded for a job must be agreed and recorded in the testcase] | Positive | TC-14.03 |
| AC-14.04 | Article events are recorded in all 13 types | Given: perform on the sample articles: submit for review, approve, reject, publish, schedule, cancel schedule, unpublish, delete, restore, physically delete, set an unlock window, edit an unlock window, cancel an unlock window<br>When: check the log<br>Then: all 13 types of event are present | 13 types per the original (set / edit / cancel an unlock window count as 3) | The audit log matches the list; article behaviour details are in Epics 3–4 (later parts), US-14 only checks the completeness of the log | Positive | TC-14.04a, TC-14.04b |
| AC-14.05 | Security event: a failed sign-in is recorded | Given: sign in with a wrong password once (AC-01.03)<br>When: check the log<br>Then: there is a failed sign-in record | Target: the account that was attempted; the actor is recorded as the attempted email / anonymous [agree on the recording convention and record it in the testcase] | The record has the time, and the IP address if the system records IP [ASSUMPTION about IP: the original does not list IP among the record components; check IP only if the implementation records it] | Security | TC-14.05 |
| AC-14.06 | Security event: a temporary sign-in lock is recorded | Given: the 5th wrong password causes a temporary lock (AC-01.06)<br>When: check the log<br>Then: there is a separate temporary-lock record, in addition to the 5th failed sign-in record | — | The two records are distinguishable: “failed sign-in” and “temporary sign-in lock” | Security | TC-14.06 |
| AC-14.07 | Every operation rejected for lack of permission is recorded with the result “rejected” | Given: an admin calls the API to edit `sysadmin1` and gets 403 (AC-12.03)<br>When: check the log<br>Then: there is a corresponding record, result = rejected | Apply the sample to at least: PERM-20, PERM-21, PERM-23 | The record has actor = the person who made the unauthorised call, target, rejected action | Security | TC-14.07 |
| AC-14.08 | The log is append-only at the database layer: the application's DB account cannot edit/delete the log | Given: use exactly the DB account that the application uses, in the test environment<br>When: try UPDATE and DELETE on the audit log table<br>Then: both are rejected by the DB layer | Checked with direct SQL, not via the application API | The DB returns a permission error (permission denied); the log data is unchanged; the application's INSERT operations still work (new events can still be recorded) | Security | TC-14.08a, TC-14.08b |
| AC-14.09 | The application provides no operation to edit/delete the log via UI/API | Given: signed in as a system admin<br>When: look for an edit/delete log operation on the UI and call the corresponding API (if an endpoint is guessed)<br>Then: no valid edit/delete log operation exists | — | UI: no edit/delete log buttons; API: no endpoint permits it, every edit/delete attempt is rejected | Security | TC-14.09 |
| AC-14.10 | System admin and admin can view, filter and search the log | Given: sign in in turn as `sysadmin1` and `admin1`<br>When: open the log, filter by actor/action/result and search by target<br>Then: both roles can view and filter/search, and the results match the filter conditions | Minimum filters checked: by actor, by action, by result [ASSUMPTION about the specific filter set: the original only says “can view, filter, search”; the exact filter set must be agreed during implementation] | The filtered result contains only records satisfying the conditions; there is pagination like the user list [ASSUMPTION about log pagination: inferred from its nature as a long list] | Positive | TC-14.10 |
| AC-14.11 | Reviewer/reporter/member/anonymous cannot view the audit log | Given: sign in in turn as reviewer, reporter, member and as anonymous<br>When: open the log page / call the log API<br>Then: rejected | Per PERM-23 | API: **403 + audit log** (this very call generates a rejected record — check that record exists when viewing again as an admin) | Permission | TC-14.11 |

## US-15 · Seed the first system admin

### US-15 · Seed the first system admin
**As a** system operator, **I want** the seed script to create the first system admin when the database is initialised, **so that** there is an administrative account immediately after installation.

**Priority:** P0 — without a correct seed, a newly installed system has no administration; a wrong seed (hard-coded password, overwriting a changed password) is a security vulnerability | **Dependencies:** None (it is the starting point for US-01/US-10)

**Prerequisites:**
- The test environment has an empty database (no users yet) to run the seed for the first time, and a database that already has a system admin to run the seed again.
- Control over the environment variables of the seed process.

**Reference test data:**
- `SEED_ADMIN_EMAIL=seed-admin@test.local`, `SEED_ADMIN_PASSWORD=Seed#Admin-Test-1`.
- Sample changed password after the first sign-in: `Seed#Admin-Test-2`.

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-15.01 | Seeding on an empty DB creates exactly one system admin from the environment variables | Given: the DB has no system admin yet, and both environment variables are set<br>When: run the seed script<br>Then: exactly 1 `system-admin` account is created with the email from `SEED_ADMIN_EMAIL` | Email/password from the env, not values in the source | DB: exactly 1 user, role = `system-admin`, email = `seed-admin@test.local`; the password is stored as a hash (AC-01.13) | Positive | TC-15.01 |
| AC-15.02 | The initial email and password are not hard-coded in the source | Given: the seed source code and the configuration in the repo<br>When: search for the sample seed password/email strings in the source<br>Then: no specific value is found; the source only reads from environment variables | Search for `Seed#Admin-Test-1` and `seed-admin@test.local` | Search results in the source: 0 locations containing these two values (except test/fixture files clearly marked as test data, if any) | Security | TC-15.02 |
| AC-15.03 | Re-running the seed when a system admin already exists: no duplicate is created | Given: the DB already has a system admin created by the seed<br>When: run the seed a second time with the same environment variables<br>Then: no account is added | — | DB: the number of users and the number of system admins are unchanged; the seed finishes without error (or reports “a system admin already exists, skipping” — agree on one behaviour and record it in the testcase) | Negative | TC-15.03 |
| AC-15.04 | Re-running the seed does not overwrite a changed password | Given: the seed system admin has changed their password to `Seed#Admin-Test-2`<br>When: run the seed again (the env still holds the initial password)<br>Then: the current password is not reset | — | Signing in with `Seed#Admin-Test-2` succeeds; with the initial env password fails | Security | TC-15.04 |
| AC-15.05 | Missing `SEED_ADMIN_EMAIL`: the seed reports a clear error and creates nothing | Given: empty DB, `SEED_ADMIN_EMAIL` unset, `SEED_ADMIN_PASSWORD` still present<br>When: run the seed<br>Then: the seed fails with an error clearly stating which variable is missing | — | Exit code ≠ 0 or an equivalent error message naming the missing variable; DB: 0 users | Negative | TC-15.05 |
| AC-15.06 | Missing `SEED_ADMIN_PASSWORD`: the seed reports a clear error and creates nothing | Given: empty DB, `SEED_ADMIN_EMAIL` present, `SEED_ADMIN_PASSWORD` unset<br>When: run the seed<br>Then: as AC-15.05 | — | The error names `SEED_ADMIN_PASSWORD`; DB: 0 users | Negative | TC-15.06 |
| AC-15.07 | Both variables missing: the seed reports an error and creates nothing | Given: empty DB, both variables unset<br>When: run the seed<br>Then: a clear error is reported, no account is created | — | DB: 0 users; the error contains no password value | Negative | TC-15.07 |
| AC-15.08 | A password change is mandatory at the first sign-in: until it is changed, the system cannot be used | Given: the seed system admin has just been created and has never signed in<br>When: sign in for the first time with the env password<br>Then: taken to a mandatory password change step before using other functions | — | UI: the mandatory password change screen; calling another function's API (for example the user list) before changing → blocked/redirected to the password change step [the specific blocking behaviour must be agreed and recorded in the testcase] | Security | TC-15.08 |
| AC-15.09 | After the first password change, later sign-ins are not forced to change it again | Given: the mandatory password change in AC-15.08 has been completed<br>When: sign out and sign in again with the new password<br>Then: go straight into the system | — | The mandatory password change step does not appear again; the “must change password” flag in the DB = false | Positive | TC-15.09 |
| AC-15.10 | The seed does not create a second system admin when the DB already has a system admin created manually by an admin | Given: the DB already has one system admin (not created by the seed)<br>When: run the seed<br>Then: no additional account is created | Original condition: “no system admin exists yet” — regardless of the source of creation | DB: the number of system admins is unchanged | Negative | TC-15.10 |

## US-16 · Manually activate and renew premium plans

### US-16 · Manually activate and renew premium plans
**As an** admin, **I want** to confirm payment and then manually activate, renew or cancel a member's plan, **so that** I can operate individual plans while there is no payment gateway yet.

**Priority:** P0 — this operation directly decides who gets to read all paid content | **Dependencies:** US-06 (pending requests), US-14 (audit log), US-05 (member-side display)

**Prerequisites:**
- Signed in as `admin1@test.local` (repeat the main ACs as `sysadmin1` — both have permission per PERM-18).
- There is at least one pending request (`member_pending`), one active plan (`member_active`), one expired plan (`member_expired`).

**Reference test data:**
- Sample activation: `member_pending`, monthly cycle, start date 2026-11-30 → expected expiry date 2026-12-30; yearly cycle, starting 2026-11-30 → expiry 2027-11-30.
- Sample note: bank transfer code `CK-20261130-001`. Sample cancellation reason: “Hoàn tiền theo yêu cầu khách hàng”.

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-16.01 | There is a list of pending requests, filterable by status and cycle | Given: there are pending requests for both the monthly and yearly cycles, and plans in other statuses<br>When: open the plan processing list and filter in turn by status and by cycle<br>Then: the results match the filters | Filters: status = pending confirmation; cycle = monthly; cycle = yearly | The list contains `member_pending` when filtering pending/monthly; combined filters give the correct intersection; counts match the DB | Positive | TC-16.01 |
| AC-16.02 | Activate a monthly plan: select the cycle + start date, the expiry date is automatically calculated as +1 month | Given: `member_pending`'s pending request<br>When: the admin activates with the monthly cycle, start date 2026-11-30, note with the bank transfer code<br>Then: the plan moves to active with an automatically calculated expiry date | Start: 2026-11-30 → expiry: **2026-12-30** (+1 month) | DB: status = active, cycle = monthly, start/expiry as above, note saved; audit log has “activate plan”; the member can read everything from the next request (AC-16.11) | Positive | TC-16.02 |
| AC-16.03 | Activate a yearly plan: the expiry date is automatically calculated as +1 year | Given: another pending request (a separate test account)<br>When: activate with the yearly cycle, starting 2026-11-30<br>Then: expiry = 2027-11-30 | Start: 2026-11-30 → expiry: **2027-11-30** (+1 year) | DB and audit log as in AC-16.02 with the yearly cycle | Positive | TC-16.03 |
| AC-16.04 | Month-addition boundary: starting on the last day of a month, the expiry date follows the system's month-addition rule | Given: activate a monthly plan with a start date that is the last day of a month (for example 2026-01-31)<br>When: the system calculates the expiry date<br>Then: the expiry date follows exactly one agreed month-addition rule (for example clamping to the last day of the target month) | [ASSUMPTION about the day-clamping rule: the original only says “+1 month”; the testcase must record the actual date-addition rule of the library/system before running — do not choose the expected date yourself] | DB: the expiry date = the date per the rule recorded in the testcase; no month-overflow error (for example not producing a date in March when incorrectly adding 1 month from 31/01) | Boundary | TC-16.04 |
| AC-16.05 | Renew an active plan: add one cycle from the current expiry date | Given: `member_active` has a monthly plan expiring 2026-12-01<br>When: the admin renews with the monthly cycle<br>Then: the new expiry date = 2027-01-01 (2026-12-01 + 1 month), the start date is unchanged | Added from the **current expiry date**, not from today | DB: the new expiry matches the addition; audit log has “renew plan” | Positive | TC-16.05 |
| AC-16.06 | Renew an **expired** plan: add one cycle from today | Given: `member_expired` expired on 2026-10-31, today is the renewal date (the test run date)<br>When: the admin renews with the monthly cycle<br>Then: the new cycle is calculated from today: start = today, expiry = today + 1 month | Added from **today** when the plan has expired | DB: status returns to active, dates as above; audit log has “renew plan” | Boundary | TC-16.06 |
| AC-16.07 | Cancelling a plan requires a reason: without a reason it is rejected | Given: an active plan of a test member<br>When: the admin submits a cancellation leaving the reason empty<br>Then: rejected at validation | Reason: empty / whitespace only | DB: the plan remains active; UI: error on the reason field; no “cancel plan” event in the audit log | Negative | TC-16.07 |
| AC-16.08 | Cancel a plan with a reason: reading rights change immediately per the reading rights table | Given: an active plan<br>When: the admin cancels with a valid reason<br>Then: plan status = cancelled and reading rights change immediately from the next request | Cancellation date = the date the cancellation is performed; reading rights after cancellation per section 7.2: read in full articles whose original publish date ≤ the cancellation date **[ASSUMPTION — assumption no. 3 of the original]** | DB: status = cancelled, reason saved; audit log has “cancel plan” with the reason; a read request by that member for an article newer than the cancellation date returns only the preview | Positive | TC-16.08a, TC-16.08b |
| AC-16.09 | Automatic expiry: the system changes the plan status by itself, with no admin operation needed | Given: a plan whose expiry date has passed (adjust the data/job per the time-testing mechanism)<br>When: the system's expiry job/check runs<br>Then: the plan status automatically moves to expired | No admin operation in the When step | DB: status = expired; audit log has an “automatic expiry” event; reading rights from the next request per US-47 (read in full articles whose original publish date ≤ the expiry date) | Positive | TC-16.09 |
| AC-16.10 | Activating an already-processed request (no longer pending) is rejected | Given: `member_pending`'s request was already activated in AC-16.02<br>When: the admin (or another admin) submits activation again for the same request<br>Then: rejected, no additional cycle is added | Protection against duplicate processing by two admins at the same time belongs to this same AC | DB: the expiry date is unchanged; there is no second activation record in the audit log (or there is a rejected record — agree on one and record it in the testcase) | Negative | TC-16.10 |
| AC-16.11 | Reading rights are checked against the plan data in the DB on **every request**, not by session/token | Given: `member_pending` is signed in with an old session created **before** activation, currently only able to view previews<br>When: the admin activates the plan (AC-16.02) and the member reloads the article page **using that same old session, without signing in again**<br>Then: can read everything immediately | No sign-out/sign-in throughout this AC | The article response contains the full content; conversely, when the plan is cancelled/expired (AC-16.08/09), an open session also loses full rights from the next request | Security | TC-16.11a, TC-16.11b |
| AC-16.12 | Reviewer/reporter/member cannot activate/renew/cancel plans | Given: sign in in turn as reviewer, reporter, member<br>When: call the activate/renew/cancel plan APIs<br>Then: every call is rejected | Per PERM-18 | API: **403 + audit log** for each actor/operation; DB: the plan is unchanged | Permission | TC-16.12 |
| AC-16.13 | The note field at activation is saved and can be viewed again | Given: activate with the note `CK-20261130-001` (AC-16.02)<br>When: reopen the detail of the processed plan/request<br>Then: the note is displayed exactly as entered | The note is an optional field [ASSUMPTION about whether it is mandatory: the original says “There is a note field”, it does not say mandatory; it is assumed not mandatory — activation without a note still succeeds, checked together in this TC] | DB/UI: the note matches; activation without a note on another request still succeeds | Positive | TC-16.13 |

## US-17 · Handling locked or deleted editorial accounts

### US-17 · Handling locked or deleted editorial accounts
**As an** admin, **I want** to lock or delete reporter / reviewer accounts without damaging article data, **so that** I can manage personnel safely.

**Priority:** P0 — handling this wrong loses data of articles that are currently published, or lets a departed employee keep access | **Dependencies:** US-11 (lock/delete operations), US-14 (audit log), US-25 (holding table, later part), US-36 (scheduling, later part)

**Prerequisites:**
- Signed in as `admin1@test.local` (or `sysadmin1`).
- The target reporter has sufficient data: a `draft` article, an `in_review` article, a `published` article. The target reviewer has set at least one scheduled publish in the future.

**Reference test data:**
- `reporter_target@test.local` — a secondary reporter used exclusively for US-17 (recreatable), owner of `article_target_draft`, `article_target_in_review`, `article_target_published`.
- `reviewer_target@test.local` — a secondary reviewer who has set a schedule for a `scheduled` article that will become due after the time of locking/deletion.

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-17.01 | Lock an account: all of that account's sessions are invalidated immediately | Given: `reporter_target` is signed in on an active session<br>When: the admin locks the account<br>Then: that session is invalidated immediately | Checked immediately after the lock operation, without waiting for session expiry | API using the old session: 401; private pages redirect to login; signing in again with the correct password is also rejected as in AC-01.12 | Security | TC-17.01 |
| AC-17.02 | Delete an account: all sessions are invalidated immediately | Given: `reporter_target` (a separate test account) has an active session<br>When: the admin deletes the account<br>Then: the session is invalidated immediately | — | As AC-17.01; the account can no longer sign in | Security | TC-17.02 |
| AC-17.03 | Change an account's role: all sessions are invalidated immediately, and the user must sign in again with the new role | Given: a reporter has an active session<br>When: the admin changes their role (for example reporter → reviewer)<br>Then: the old session is invalidated; on signing in again, permissions follow the new role | — | Old session: 401; after signing in again: menus/permissions match the new role, the old role's permissions are gone | Security | TC-17.03 |
| AC-17.04 | Reporter is **locked**: their articles keep their status | Given: `reporter_target` has draft, in_review and published articles<br>When: the admin locks the account<br>Then: all 3 articles keep their status | [CONFIRMED 2026-11-30 (ASM-02)] | DB: the 3 articles' statuses are unchanged; the published article still displays to readers; the audit log has only the account lock event, no article status change events | Positive | TC-17.04 |
| AC-17.05 | Locked reporter: cannot sign in/operate while locked, and can use the account again once unlocked | Given: `reporter_target` is locked<br>When: (a) try to sign in and call the edit-article API using the old session; (b) the admin unlocks and the reporter signs in again<br>Then: (a) all are rejected; (b) sign-in and work proceed normally, articles remain in the same status as AC-17.04 | — | (a) 401/403 as appropriate to each operation; (b) sign-in succeeds, can edit their own draft article | Negative | TC-17.05 |
| AC-17.06 | Reporter is **deleted**: all of their articles move into the holding table | Given: `reporter_target` (a separate test account for deletion) has articles in multiple statuses<br>When: the admin deletes the account<br>Then: every article of that reporter goes into the holding table (`deleted`) | Per US-25: held for 30 days and then physically deleted | DB: every article of the reporter has status `deleted` and the physical deletion date = the account deletion date + 30 days; articles do not appear in the normal list; the audit log has the account deletion event and the corresponding article deletion events | Positive | TC-17.06 |
| AC-17.07 | Reporter is deleted: a currently published article is unpublished before going into the holding table | Given: `reporter_target` has `article_target_published` currently displayed<br>When: the admin deletes the account<br>Then: the published article is unpublished first, then moved into the holding table; the URL returns 404 | [CONFIRMED 2026-11-30 (ASM-01): published articles are unpublished, then moved into the holding table] | Article URL: **404**; the article disappears from the home page/category/ranking/search; final status in the DB: `deleted` | Negative | TC-17.07 |
| AC-17.08 | Lock/delete a reviewer: schedules set by that reviewer **still run** | Given: `reviewer_target` has set a publish schedule for a `scheduled` article at time T<br>When: the admin locks (scenario 1) or deletes (scenario 2) the reviewer before T, then wait until T<br>Then: the article still auto-publishes on schedule | [CONFIRMED 2026-11-30 (ASM-02)]; maximum delay **1 minute (default)** as in US-36 | At T + ≤1 minute: the article moves to `published`, displayed to readers; the publisher is recorded as the reviewer who set the schedule; the audit log has the automatic publish event | Positive | TC-17.08a, TC-17.08b |
| AC-17.09 | Article data is not corrupted when an editorial account is locked/deleted | Given: after locking (AC-17.04) or deleting (AC-17.06) the account<br>When: check the metadata and HTML files of the related articles<br>Then: the metadata is intact, the HTML files are still accessible via the server mechanism (except articles that have gone into the holding table, which can only be viewed via the holding screen) | Compare title/slug/owner before and after | No metadata is lost, no error when the admin opens an article; historical author/owner information remains traceable [how the author is displayed after the account is deleted must be agreed and recorded in the testcase] | Positive | TC-17.09 |
| AC-17.10 | Reporter/reviewer/member cannot lock/delete other editorial accounts themselves | Given: sign in in turn as reporter, reviewer, member<br>When: call the API to lock/delete `reporter_target`<br>Then: rejected | Per PERM-17 | API: **403 + audit log** each time; the status of `reporter_target`'s account and articles is unchanged | Permission | TC-17.10 |

---

## Part 1 Appendix — Quick Reference

- **Stories in Part 1:** US-01, US-02, US-03, US-04, US-05, US-06 (Epic 1) and US-10, US-11, US-12, US-13, US-14, US-15, US-16, US-17 (Epic 2) — a total of **14 stories**.
- **Shared rules:** PERM-01…PERM-23 (23 permission rules), TRANS-01…TRANS-30 (30 state transition rules).
- **Assumptions marked in Part 1 (need confirmation, not decided unilaterally):**
  1. Reading rights when a plan is cancelled = as if expired at the cancellation date (section 7.2, AC-16.08) — assumption no. 3 of the original.
  2. Reporter is locked: articles keep their status (AC-17.04) — assumption no. 2 of the original.
  3. Reporter is deleted: currently published articles are also unpublished and then go into the holding table (AC-17.07) — assumption no. 1 of the original, marked **[NEEDS CONFIRMATION]**.
  4. Schedules of a locked/deleted reviewer still run (AC-17.08) — assumption no. 2 of the original.
  5. Every member can save articles (PERM-04) — assumption no. 4 of the original, details in US-43 in a later part.
  6. Local [ASSUMPTION]s within individual ACs: resetting the failed sign-in counter after a successful attempt (AC-01.05), not extending the lock when trying during the lock (AC-01.07), only the newest reset link remains valid (AC-04.06), the session performing the password change is kept (AC-04.09), resetting the password does not automatically unlock the account (AC-04.11), code 401 for anonymous calling the save-article API (PERM-04), code 404 when a reporter views another person's unpublished article (PERM-05), the month-addition rule on the last day of a month (AC-16.04), the activation note not being mandatory (AC-16.13), the audit log filter set and log pagination (AC-14.10), partial matching when searching for users (AC-13.06), the behaviour when a member with an active plan sends a new request (AC-06.10), a signed-in person using the registration form (AC-03.08), the notification email when registering with a duplicate (AC-03.06).
- Every item in the assumption list above must have its decision settled and the [ASSUMPTION] label removed before the corresponding testcase is considered an official acceptance criterion.
# ——— Part 2: Epic 3 & Epic 4 ———

> Source: `user-stories.md`. This part details Epic 3 (US-20 to US-25) and Epic 4 (US-30 to US-34, US-36, US-37 — there is no US-35). Each Acceptance Criterion (AC) is atomic, measurable, and ready for direct testcase generation. All permission checks are performed on the server: an unauthorized API call returns HTTP 403 and is written to the audit log; hiding a button in the UI is not a substitute for the server check. Numbers marked **(default)** are preserved from the source document. Points with no decision yet are marked **[ASSUMPTION]**.

## Shared Test Data Conventions

- **Actors:** `SYS` = system-admin; `ADM1`, `ADM2` = admin; `REV1`, `REV2` = reviewer; `REP1`, `REP2` = reporter; `MEM-P` = member with an active premium plan; `MEM-F` = member with no plan / plan pending confirmation; `MEM-E` = member with an expired plan; `ANON` = anonymous (not signed in); `CRAWLER` = bot/crawler accessing as anonymous.
- **Sample articles:** `A-DRAFT` (draft, owner REP1), `A-DRAFT2` (draft, owner REP2), `A-REV` (in_review, owner REP1), `A-APPR` (approved, owner REP1), `A-SCHED` (scheduled, owner REP1, scheduled time in the future), `A-PUB` (published, owner REP1, slug `a-pub`), `A-PUB2` (published, owner REP2), `A-UNPUB` (unpublished, owner REP1, previously published), `A-DEL` (deleted, in the trash), `A-REVOPEN` (published + 1 open revision, owner REP1).
- **Shared boundary values:** time is in JST (UTC+9); the publish date display format is `YYYY年M月D日 HH:MM` (e.g. `2026年11月30日 09:05`); the signed URL for the HTML file is valid for 5 minutes (default, US-53); the trash retains articles for 30 days.

---

## Epic 3 — Article Authoring (Reporter)

### US-20 · Create Article
**As a** reporter, **I want** to create a new article consisting of metadata and content, **so that** I can prepare news for publication.

**Priority:** P0 — if articles cannot be created, the entire downstream lifecycle does not exist | **Depends on:** US-01 (sign-in), US-50, US-53

**Preconditions:**
- The actor is signed in with the reporter, admin, or system-admin role.
- No existing article uses the intended slug (except in the duplicate-slug check case).
- The private bucket for HTML files and the metadata database are ready for writing.

**Reference test data:**
- Valid actors: REP1, ADM1, SYS. Forbidden actors: REV1, MEM-P, MEM-F, ANON.
- Sample new article: title `Thủ đô mở tuyến metro mới`, intended slug `thu-do-mo-tuyen-metro-moi`, category Society, with a cover image + alt + caption.
- Duplicate slugs: slug `a-pub` of the already published A-PUB and the slug of A-DRAFT (draft, not yet published).

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-20.01 | Only reporters, admins, and system-admins can create articles | Given the actor is REV1, MEM-P, or ANON / When calling the create-article API / Then it is rejected | 3 forbidden actors, fully valid payload | HTTP 403 for all 3; no new article record in the DB; the rejected action is written to the audit log | Permission | TC-20.01 |
| AC-20.02 | A newly created article has draft status | Given REP1 submits a valid create form / When saving succeeds / Then the article is in draft status | Title `Thủ đô mở tuyến metro mới` | The DB records status = `draft`; the article appears in REP1's article list (US-24) and does not appear on the home page / category / ranking / reader search | Functional | TC-20.02 |
| AC-20.03 | The creator is the owner of the article | Given ADM1 creates an article / When saving / Then ADM1 is the owner | Compared with an article created by REP1 | The owner field = ADM1's ID (not REP1, not null); ADM1's article does not appear in REP1's "my articles" list | Functional | TC-20.03 |
| AC-20.04 | Minimum metadata is stored completely in the database | Given REP1 enters full metadata / When saving / Then the DB contains all 9 field groups | Title, slug, category, sub-topic, sapo (dek), cover image + alt + caption, author, keywords, estimated reading time | Read back from the DB: 9/9 field groups match exactly the entered values; no entered field is null | Data | TC-20.04 |
| AC-20.05 | There is no manual 会員限定 input field | Given REP1 opens the create-article form / When inspecting the form / Then there is no 会員限定 field / checkbox | Scan the entire create and edit forms | No 会員限定 input control exists; new articles are restricted by default per US-42 | UI | TC-20.05 |
| AC-20.06 | Content is stored as an HTML file in the private bucket; the DB only keeps the key | Given REP1 enters the article body / When saving / Then the content is in an HTML file and the DB only keeps the key / path | Body contains paragraphs, subheadings, in-article images | The DB does not contain the full HTML in a content column; an HTML file exists in the private bucket; accessing the file without a signed URL returns 403 (US-53) | Data / Security | TC-20.06 |
| AC-20.07 | In-article images are public on the CDN | Given the article has an image embedded in the body / When saving and opening the image via its public URL / Then the image loads without a signed URL | 1 in-article image compared with the HTML file of the same article | The image URL returns HTTP 200 for ANON; the HTML file URL without a signature returns 403 | Security | TC-20.07 |
| AC-20.08 | **[SUPERSEDED 2026-11-30: the URL now ends with an 8-character public id, so slugs cannot collide; the same words may be reused]** A duplicate slug reports an error immediately on the form | Given an article already uses slug `a-pub` / When REP1 enters slug `a-pub` for a new article / Then the form reports a duplicate error immediately and does not allow saving | Try the slug of A-PUB (published) and the slug of A-DRAFT (draft) | The duplicate-slug error message is shown on the form in both cases; no second record with slug `a-pub` is created in the DB | Validation | TC-20.08 |
| AC-20.09 | **[REVISED 2026-11-30: uniqueness is guaranteed by the public id in `{category}-{words}-{id}`]** A valid slug is unique across the whole system | Given REP1 creates 2 articles with 2 different slugs / When saving both / Then each article keeps its own slug | Slugs `bai-mot` and `bai-hai` | The DB contains exactly 2 articles with non-duplicate slugs; changing one article's slug to the other's is reported as an error as in AC-20.08 | Validation | TC-20.09 |
| AC-20.10 | The slug can be edited while the article has never been published | Given A-DRAFT has never been published / When REP1 edits the slug / Then the new slug is accepted | Change `a-draft` to `a-draft-moi`; the new slug is unused | The DB records the new slug; the article remains in draft status | Functional | TC-20.10 |
| AC-20.11 | A draft is visible only to its owner, reviewers, admins, and system-admins | Given REP1's A-DRAFT / When REP2, MEM-P, ANON access its URL / article management / Then they cannot see the article | REP2 is another reporter; REV1, ADM1, SYS are actors allowed to see it | REP2, MEM-P, ANON: not visible in the management list; direct access returns 404 [ASSUMPTION: 404 instead of 403 so as not to reveal existence]; REV1, ADM1, SYS, REP1 (owner): can see it | Permission | TC-20.11 |
| AC-20.12 | A draft missing required fields can still be saved as draft | Given REP1 enters only the title, with no category / content / image yet / When saving the draft / Then saving succeeds as draft | Missing in turn: category, content, cover image | The article is in draft status; missing fields are only blocked at the submit-for-review step (US-23), not when saving a draft [ASSUMPTION: the source only specifies the check at submit for review] | Functional | TC-20.12 |

### US-21 · Edit Article
**As a** reporter, **I want** to edit the metadata and content of my own article, **so that** I can update it or fix errors.

**Priority:** P0 — the edit + withdraw-to-draft + revision flow is the core of the article lifecycle | **Depends on:** US-20, US-23, US-32, US-33

**Preconditions:**
- The actor is signed in; the target article exists in one of the statuses draft / in_review / approved / scheduled / published.
- For a reporter: the target article was created by that reporter (owner = actor).
- For a published article: the currently displayed version data exists for comparison against "unchanged".

**Reference test data:**
- Own articles: A-DRAFT, A-REV, A-APPR, A-SCHED, A-PUB (owner REP1). Another person's articles: A-DRAFT2, A-PUB2 (owner REP2).
- Actors: REP1 (owner), REP2 (another reporter), ADM1, SYS, REV1 (no edit permission), MEM-P, ANON.

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-21.01 | A reporter editing another person's article is rejected on the server | Given REP2's A-DRAFT2 / When REP1 calls the API to edit metadata or content / Then it is rejected | Try editing both the title and the body | HTTP 403 on both calls; A-DRAFT2's content is unchanged; the rejection is written to the audit log | Permission | TC-21.01 |
| AC-21.02 | Reviewers, members, and anonymous users cannot edit any article | Given REP1's A-DRAFT / When REV1, MEM-P, ANON call the edit API / Then they are rejected | 3 actors, valid edit payload | HTTP 403 for all 3; the article is unchanged | Permission | TC-21.02 |
| AC-21.03 | Admins and system-admins can edit any reporter's article | Given REP2's A-DRAFT2 / When ADM1 edits, then SYS edits / Then both saves succeed | Edit the sapo, then edit the keywords | The DB records the new value after each save; the last-editor field is ADM1 then SYS respectively (AC-21.13) | Permission | TC-21.03 |
| AC-21.04 | A draft article is edited directly, with no need to withdraw | Given REP1's A-DRAFT / When REP1 edits the title and body and saves / Then the article remains draft with the new content | Change the title, add 1 paragraph | Status remains `draft`; the new content is displayed when the article is reopened | Functional | TC-21.04 |
| AC-21.05 | An in_review article cannot be edited directly | Given A-REV is in_review / When REP1 calls the direct edit API / Then it is blocked | The withdraw-to-draft action has not been performed | The API rejects the edit [ASSUMPTION: HTTP 409 or 403, the error code needs to be decided]; content is unchanged; the article remains in_review | State | TC-21.05 |
| AC-21.06 | After withdrawing an in_review article to draft, it can be edited | Given REP1's A-REV / When REP1 withdraws it to draft and then edits / Then the edit saves successfully | Withdraw, edit the title | Status changes in_review → draft; after editing it remains draft; it must be submitted for review again from the start (US-23) to return to in_review | State | TC-21.06 |
| AC-21.07 | Withdraw an approved article to draft in order to edit it | Given REP1's A-APPR / When REP1 withdraws it to draft / Then the article returns to draft and can be edited | The article was previously approved by REV1 | Status approved → draft; the previous approval result is no longer valid: after editing and resubmitting, the article must be approved again (US-32) | State | TC-21.07 |
| AC-21.08 | Withdrawing a scheduled article to draft cancels the schedule | Given A-SCHED has a future scheduled time / When REP1 withdraws it to draft / Then the schedule is cancelled along with it | Original scheduled time: tomorrow 09:00 JST | Status scheduled → draft; the scheduled-time field is cleared / invalidated; at the old scheduled time the article does not auto-publish | State | TC-21.08 |
| AC-21.09 | Only the article owner, admins, and system-admins can withdraw an article to draft | Given REP1's A-REV / When REP2 and REV1 call the withdraw API / Then they are rejected | REP2 = another reporter; REV1 = reviewer (matrix: ❌) | HTTP 403 for REP2 and REV1; A-REV remains in_review | Permission | TC-21.09 |
| AC-21.10 | Editing a published article creates a revision; it does not edit the displayed version directly | Given A-PUB is published / When REP1 chooses to edit / Then the system creates a revision in rev_draft | Edit the title and 1 body paragraph in the revision | A rev_draft revision attached to A-PUB exists; the reader page `/articles/a-pub` still displays the old title and content intact | State | TC-21.10 |
| AC-21.11 | Each article has at most 1 open revision | Given A-REVOPEN already has 1 rev_draft revision / When REP1 or ADM1 creates a second revision / Then it is blocked | Try creating a new revision while the old revision is in rev_draft, then while it is in rev_in_review | Both attempts are rejected; there is still exactly 1 open revision; a message states the article has an unfinished revision [ASSUMPTION: message wording] | State | TC-21.11 |
| AC-21.12 | The article owner can cancel a revision while it is in rev_draft | Given A-PUB's revision is in rev_draft / When REP1 (article owner) cancels the revision / Then the revision is cancelled and the original article is unchanged | Cancel in rev_draft; try cancelling again when the revision has moved to rev_in_review | In rev_draft: cancellation succeeds, no open revision remains, A-PUB displays as before; in rev_in_review: it cannot be cancelled directly this way [ASSUMPTION: must wait for rejection back to rev_draft or ask a reviewer to handle it] | State | TC-21.12 |
| AC-21.13 | Each content save creates a new HTML version; it does not overwrite the old file | Given A-DRAFT has HTML file version 1 / When REP1 edits the content and saves twice in a row / Then new versions are added | Save 1 adds paragraph A, save 2 adds paragraph B | At least 3 HTML files / versions exist (file names have different versions or hashes); version 1's file still has its old content and is not overwritten | Data | TC-21.13 |
| AC-21.14 | The last edit time and last editor are recorded | Given REP2's A-DRAFT2 / When ADM1 edits the article / Then the metadata records that edit | Record time T and actor ADM1 before editing | The DB records updated_at = T (to the second) and updated_by = ADM1, different from owner REP2; the owner does not change | Data | TC-21.14 |
| AC-21.15 | The slug is locked after the first publish | Given A-PUB has been published for the first time / When REP1 or ADM1 edits the slug (including via a revision) / Then it is rejected | Try changing `a-pub` to `a-pub-moi` in the edit form and via the API | The slug remains `a-pub`; the URL `/articles/a-pub` is unchanged; the error / locked status is displayed on the form | Validation | TC-21.15 |


### US-22 · Delete Article
**As a** reporter, **I want** to delete my own articles that are no longer used, **so that** I can keep the article store tidy.

**Priority:** P0 — deleting in the wrong status / by the wrong owner causes loss of published articles or a permission leak | **Depends on:** US-20, US-21, US-25

**Preconditions:**
- The actor is signed in; the target article exists in draft / in_review / approved / scheduled / published / unpublished status.
- For a reporter: the article was created by them; an approved / scheduled article that has not been withdrawn to draft cannot yet be deleted.

**Reference test data:**
- REP1's articles by status: A-DRAFT (draft), A-REV (in_review), A-APPR (approved), A-SCHED (scheduled), A-PUB (published), A-UNPUB (unpublished).
- Another person's articles: A-DRAFT2, A-PUB2 (owner REP2). Forbidden actors: REV1, MEM-P, ANON.

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-22.01 | A reporter can delete their own draft article | Given REP1's A-DRAFT / When REP1 deletes and confirms / Then the article moves to deleted | Confirm in the confirmation dialog | Status = `deleted`; the article enters the trash (US-25); it disappears from REP1's article list | Functional | TC-22.01 |
| AC-22.02 | A reporter can delete their own unpublished article | Given REP1's A-UNPUB / When REP1 deletes and confirms / Then the article moves to deleted | A-UNPUB was previously published then unpublished | Status = `deleted`; it enters the trash | Functional | TC-22.02 |
| AC-22.03 | A reporter deleting another person's article is rejected on the server | Given REP2's A-DRAFT2 and A-UNPUB / When REP1 calls the delete API / Then it is rejected | 2 articles, 2 different statuses | HTTP 403 both times; both articles keep their status; the rejection is written to the audit log | Permission | TC-22.03 |
| AC-22.04 | An approved article that has not been withdrawn to draft cannot be deleted | Given REP1's A-APPR / When REP1 calls the delete API directly / Then it is blocked | Not yet withdrawn to draft | The API rejects it [ASSUMPTION: HTTP 409]; the article remains approved; after withdrawing to draft (US-21) it can be deleted per AC-22.01 | State | TC-22.04 |
| AC-22.05 | A scheduled article that has not been withdrawn to draft cannot be deleted | Given REP1's A-SCHED / When REP1 calls the delete API directly / Then it is blocked | The article still has a future schedule | The API rejects it; the article remains scheduled and the schedule remains intact; withdrawing to draft cancels the schedule and allows deletion | State | TC-22.05 |
| AC-22.06 | A reporter can never delete a published article | Given REP1's A-PUB / When REP1 calls the delete API / Then it is rejected | REP1's own article, currently published | HTTP 403; the article remains published and still accessible at `/articles/a-pub`; the rejection is written to the audit log | Permission | TC-22.06 |
| AC-22.07 | The delete button for a published article is disabled with an explanation for the reporter | Given REP1 opens their own A-PUB / When inspecting the delete button / Then the button is disabled with an explanation | Compared with the enabled delete button on A-DRAFT | The delete button on A-PUB is disabled + shows the reason a reporter cannot delete a published article; on A-DRAFT the delete button is enabled normally | UI | TC-22.07 |
| AC-22.08 | Admins / system-admins can delete a published article (auto-unpublishing first) | Given A-PUB2 is published / When ADM1 deletes and confirms / Then the article is unpublished first and then moves to deleted | Check the order: the URL becomes 404 before entering the trash [ASSUMPTION: observed via the audit log containing an unpublish event followed by a delete event] | Status = `deleted`; `/articles/a-pub2` returns 404; the audit log records both the unpublish and the delete with actor ADM1 | State | TC-22.08 |
| AC-22.09 | Reviewers, members, and anonymous users cannot delete any article | Given REP1's A-DRAFT / When REV1, MEM-P, ANON call the delete API / Then they are rejected | 3 actors | HTTP 403 for all 3; the article remains draft | Permission | TC-22.09 |
| AC-22.10 | Deletion requires confirmation; cancelling the confirmation does not delete | Given REP1 clicks delete on A-DRAFT / When the confirmation dialog appears and REP1 chooses Cancel / Then the article is unchanged | Choose Cancel the 1st time, Confirm the 2nd time | After Cancel: the article remains draft and does not enter the trash; after Confirm: the article moves to deleted per AC-22.01 | UI | TC-22.10 |
| AC-22.11 | An in_review article cannot be deleted directly | Given A-REV is in_review / When REP1 calls the delete API / Then it is blocked | The article is awaiting review | The API rejects it [ASSUMPTION: it must be withdrawn to draft first, as with approved / scheduled]; the article remains in_review | State | TC-22.11 |
| AC-22.12 | The delete action is written to the audit log | Given REP1 successfully deletes A-DRAFT / When SYS views the audit log / Then there is a delete record | Filter the log by target A-DRAFT | The record includes actor REP1, time, delete action, target A-DRAFT, successful result (US-14) | Audit | TC-22.12 |

### US-23 · Submit Article for Review
**As a** reporter, **I want** to submit a finished article to a reviewer, **so that** the article can be approved and published.

**Priority:** P0 — the only required-field check gate before an article enters the review queue | **Depends on:** US-20, US-21, US-30

**Preconditions:**
- The actor is the article owner (reporter) or an admin / system-admin; the article is in draft status.
- Control articles are missing each required field individually, to isolate the errors.

**Reference test data:**
- Complete article: `B-FULL` (draft, owner REP1, with title, category, content, cover image + alt).
- Articles missing each field: `B-NO-TITLE` (empty title), `B-NO-CAT` (no category selected), `B-NO-BODY` (empty content), `B-NO-IMG` (no cover image), `B-NO-ALT` (has an image but empty alt).
- Another person's article: A-DRAFT2 (owner REP2). Actors forbidden to submit: REV1, MEM-P, ANON, REP2 (for REP1's article).

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-23.01 | Submitting a complete article changes draft → in_review | Given REP1's B-FULL / When REP1 submits it for review / Then the status changes to in_review | All 4 required field groups complete | Status = `in_review`; the article appears in the reviewer's review queue (US-30) | State | TC-23.01 |
| AC-23.02 | A missing title blocks submission for review | Given B-NO-TITLE / When REP1 submits it for review / Then it is blocked and the missing field is reported | Empty title; all other fields complete | Status remains `draft`; the error message clearly states the title is missing; the article does not enter the review queue | Validation | TC-23.02 |
| AC-23.03 | A missing category blocks submission for review | Given B-NO-CAT / When REP1 submits it for review / Then it is blocked | No category selected; title, content, image + alt complete | Status remains `draft`; the error clearly states the category is missing | Validation | TC-23.03 |
| AC-23.04 | Missing content blocks submission for review | Given B-NO-BODY / When REP1 submits it for review / Then it is blocked | The HTML file is empty or contains only whitespace [ASSUMPTION: pure whitespace counts as empty] | Status remains `draft`; the error clearly states the content is missing | Validation | TC-23.04 |
| AC-23.05 | A missing cover image blocks submission for review | Given B-NO-IMG / When REP1 submits it for review / Then it is blocked | No cover image uploaded; all other fields complete | Status remains `draft`; the error clearly states the cover image is missing | Validation | TC-23.05 |
| AC-23.06 | An image present but missing alt blocks submission for review | Given B-NO-ALT / When REP1 submits it for review / Then it is blocked | Image uploaded, alt = empty string | Status remains `draft`; the error clearly states the cover image is missing alt; after adding alt, resubmission succeeds per AC-23.01 | Validation | TC-23.06 |
| AC-23.07 | Only one's own article can be submitted; submitting another person's article returns 403 | Given REP2's A-DRAFT2 / When REP1 calls the submit-for-review API / Then it is rejected | The article is complete; only the owner is wrong | HTTP 403; A-DRAFT2 remains draft; the rejection is written to the audit log | Permission | TC-23.07 |
| AC-23.08 | The status can only transition from draft | Given the article is in_review, approved, scheduled, published, unpublished / When the owner calls the submit-for-review API again / Then it is blocked | Try all 5 non-draft statuses in turn | All 5 attempts are rejected; each article's status is unchanged; no duplicate submission record is created in the queue | State | TC-23.08 |
| AC-23.09 | A reporter cannot publish their own article | Given B-FULL is already in_review or already approved / When REP1 calls the publish API / Then it is rejected | Try both when the article is newly in_review and when it is already approved | HTTP 403 both times; the article does not become published; the rejection is written to the audit log | Permission | TC-23.09 |
| AC-23.10 | Reviewers, members, and anonymous users cannot submit for review | Given REP1's B-FULL / When REV1, MEM-P, ANON call the submit-for-review API / Then they are rejected | 3 actors | HTTP 403 for all 3; the article remains draft | Permission | TC-23.10 |
| AC-23.11 | Admins / system-admins can submit for review an article they created | Given a draft article created by ADM1 / When ADM1 submits it for review / Then it changes to in_review | ADM1 is the article owner; check the same for SYS | Status = `in_review`; the article enters the review queue | Functional | TC-23.11 |
| AC-23.12 | Submitting for review is written to the audit log | Given REP1 successfully submits B-FULL / When SYS views the audit log / Then there is a submit-for-review record | Filter by target B-FULL | The record includes actor REP1, submission time, submit-for-review action, successful result (US-14) | Audit | TC-23.12 |
| AC-23.13 | Submitting a revision for review changes rev_draft → rev_in_review with the same required checks | Given A-PUB's revision is in rev_draft / When the article owner submits the revision for review / Then it changes to rev_in_review if complete | 1 complete revision; 1 revision whose image alt was deleted during editing | Complete revision: rev_in_review and enters the queue in revision form (US-30); revision missing alt: blocked, remains rev_draft | State | TC-23.13 |

### US-24 · View My Articles
**As a** reporter, **I want** to view a list of my articles by status, together with rejection reasons, **so that** I know which articles need further work.

**Priority:** P1 — the reporter's main working screen, but it does not block the article lifecycle | **Depends on:** US-20, US-21, US-32

**Preconditions:**
- The actor is signed in with the reporter role (or an admin / system-admin viewing their own articles).
- REP1 and REP2 each have articles in different statuses, for privacy comparison.

**Reference test data:**
- REP1: A-DRAFT (draft), A-REV (in_review), A-APPR (approved), A-PUB (published), A-UNPUB (unpublished), A-REVOPEN (published + open revision), 1 article just rejected with reason `Thiếu nguồn dẫn chứng`.
- REP2: A-DRAFT2 (draft), A-PUB2 (published).

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-24.01 | The list contains only articles created by that reporter | Given REP1 opens "my articles" / When the list is displayed / Then it contains only articles with owner = REP1 | REP2 has A-DRAFT2 and A-PUB2 | REP1's list does not contain A-DRAFT2; it contains all of REP1's articles in every non-deleted status | Permission | TC-24.01 |
| AC-24.02 | Articles can be filtered by each status | Given REP1 has articles in draft, in_review, approved, scheduled, published, unpublished / When filtering by each status / Then each filter returns only articles in that status | 6 filter values, at least 1 article per status | Each filter's result matches exactly the article set of the corresponding status; the draft filter does not include in_review | Functional | TC-24.02 |
| AC-24.03 | A rejected article displays the rejection reason | Given REP1's article has just been rejected by REV1 / When REP1 opens the list / Then the reason is shown next to the article | Reason entered: `Thiếu nguồn dẫn chứng` | The reason is displayed verbatim as `Thiếu nguồn dẫn chứng`; the article is in draft status | UI | TC-24.03 |
| AC-24.04 | The list also includes open revisions | Given A-REVOPEN has a revision in rev_in_review / When REP1 opens the list / Then the revision appears together with the original article | Revision in rev_draft, then rev_in_review | The revision is displayed distinctly from the original article, with its corresponding rev_draft / rev_in_review status | Functional | TC-24.04 |
| AC-24.05 | Another reporter's articles are visible only as a reader sees them, when published | Given REP1 looks up REP2's articles / When opening A-DRAFT2 and A-PUB2 / Then A-DRAFT2 is not visible and A-PUB2 is visible in published-article form | A-DRAFT2 is draft; A-PUB2 is published | A-DRAFT2: appears in none of REP1's lists; management access returns 404 [ASSUMPTION as in AC-20.11]; A-PUB2: readable via `/articles/a-pub2` per read permissions, with no edit / delete / submit-for-review buttons | Permission | TC-24.05 |
| AC-24.06 | A deleted article is no longer in one's own list | Given REP1 deletes A-DRAFT (US-22) / When reopening the list / Then the article is gone | Also check when filtering by draft status | A-DRAFT is absent from every filter; only admins / system-admins see it in the trash (US-25) | Functional | TC-24.06 |
| AC-24.07 | Calling the list API for another person is limited to one's own articles | Given REP1 calls the list API with parameter owner = REP2 / When the server processes it / Then it does not return REP2's unpublished articles | The owner parameter is manually tampered with in the request | The response does not contain A-DRAFT2; it contains only REP1's articles or is rejected with 403 [ASSUMPTION: the server ignores / overwrites owner with the actor; this needs to be decided] | Permission / Security | TC-24.07 |

### US-25 · Trash for Deleted Articles
**As an** admin, **I want** deleted articles to be retained for 30 days before physical deletion, **so that** they can be restored if deleted by mistake.

**Priority:** P0 — concerns permanent data loss and recovery from mistaken deletion | **Depends on:** US-22, US-14

**Preconditions:**
- At least 1 article is in deleted status with a known deletion time.
- Checking actors include ADM1, SYS (allowed to view / restore) and REP1, REV1, MEM-P (forbidden).
- The physical-deletion job can be triggered manually on simulated time to test the 30-day boundary [ASSUMPTION: the test environment can control the clock / job].

**Reference test data:**
- `A-DEL` (deleted on day D, owner REP1), `A-DEL-29` (deleted 29 days ago), `A-DEL-30` (deleted 30 days ago), `A-DEL-31` (deleted 31 days ago).
- Shared image: `img-shared.jpg` used by both A-DEL and A-PUB; orphan image: `img-orphan.jpg` used only by A-DEL.

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-25.01 | A deleted article is not displayed anywhere except the trash | Given A-DEL is deleted / When ANON, MEM-P, REP1 (former owner) access its URL and lists / Then the article is not visible | Check the home page, category, ranking, search, and REP1's article list | The article URL returns 404; the article is absent from every list / search / ranking; it appears only on the admin trash screen | Functional | TC-25.01 |
| AC-25.02 | Only admins and system-admins can view the trash | Given A-DEL is in the trash / When REP1, REV1, MEM-P, ANON open the trash screen or call the API / Then they are rejected | 4 forbidden actors, compared with ADM1, SYS who can view | HTTP 403 for the 4 forbidden actors; ADM1 and SYS can view the list | Permission | TC-25.02 |
| AC-25.03 | The trash list displays the physical-deletion date | Given A-DEL was deleted on day D / When ADM1 views the trash / Then the physical-deletion date shown = D + 30 days | D = 2026年11月1日 | The displayed date = 2026年12月1日; matching D + 30 days | UI / Data | TC-25.03 |
| AC-25.04 | Restoring an article from the trash returns it to draft | Given A-DEL was a published article before deletion / When ADM1 restores it / Then the article returns to draft, not to published | A-DEL was previously published; its slug is already locked | Status = `draft`; the article reappears in the owner's list in draft status; the public URL still returns 404 until it is published again; the slug is unchanged because it was locked after the first publish | State | TC-25.04 |
| AC-25.05 | Only admins and system-admins can restore; a reporter cannot restore even their own article | Given REP1's A-DEL / When REP1 and REV1 call the restore API / Then they are rejected | REP1 is the article's former owner | HTTP 403 for REP1 and REV1; the article remains deleted; the rejection is written to the audit log | Permission | TC-25.05 |
| AC-25.06 | Before 30 days, the article has not been physically deleted | Given A-DEL-29 has been in the trash for 29 days / When the physical-deletion job runs / Then the article can still be restored | Lower boundary: 29 days; check both the metadata and the HTML files | The metadata and all HTML versions remain intact; ADM1 successfully restores it to draft | Time Boundary | TC-25.06 |
| AC-25.07 | After 30 days, the job physically deletes the metadata and all HTML versions | Given A-DEL-31 has been in the trash for 31 days and has 3 HTML versions / When the physical-deletion job runs / Then the data is permanently deleted | Upper boundary: 31 days; compare A-DEL-30 at exactly 30 days [ASSUMPTION: deletion occurs once past 30 days, i.e. on day 31] | A-DEL-31: the metadata record disappears from the DB, all 3 HTML files are deleted, restore returns 404; A-DEL-30 is handled exactly per the decided assumption | Time Boundary | TC-25.07 |
| AC-25.08 | Physical deletion deletes images no longer used by any article and keeps images still shared | Given A-DEL-31 uses its own `img-orphan.jpg` and `img-shared.jpg` shared with A-PUB / When the physical-deletion job runs / Then only the orphan image is deleted | 2 images, 1 orphan, 1 shared | `img-orphan.jpg` is deleted from the public CDN; `img-shared.jpg` still loads with HTTP 200 and A-PUB displays the image normally | Data | TC-25.08 |
| AC-25.09 | Restoration is written to the audit log | Given ADM1 restores A-DEL / When SYS views the audit log / Then there is a restore record | Filter by target A-DEL | The record includes actor ADM1, time, restore action, successful result (US-14) | Audit | TC-25.09 |
| AC-25.10 | Physical deletion is written to the audit log | Given the physical-deletion job processes A-DEL-31 / When SYS views the audit log / Then there is a physical-deletion record | The recorded actor is the system / job [ASSUMPTION: actor = system job] | The record includes the job run time, physical-deletion action, target A-DEL-31, successful result (US-14) | Audit | TC-25.10 |

---

## Epic 4 — Review & Publishing (Reviewer)


### US-30 · Review Queue
**As a** reviewer, **I want** to view a list of articles and revisions awaiting review, **so that** I can process them in order.

**Priority:** P0 — the sole input to the entire approval / publishing stage | **Depends on:** US-23, US-21 (revisions)

**Preconditions:**
- The actor is signed in with the reviewer, admin, or system-admin role.
- The queue already contains both in_review articles and rev_in_review revisions with different submission times.

**Reference test data:**
- Sample queue: `Q1` (in_review article, owner REP1, category Society, submitted 09:00), `Q2` (rev_in_review revision of A-PUB, owner REP1, submitted 09:30), `Q3` (in_review article, owner REP2, category Economy, submitted 10:00).
- Articles not in the queue: A-DRAFT (draft), A-APPR (approved), A-PUB (published).

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-30.01 | The queue contains in_review articles and rev_in_review revisions | Given Q1, Q2, Q3 are waiting / When REV1 opens the queue / Then all 3 items are visible | 2 regular articles + 1 revision | The list contains exactly 3 items: Q1, Q2, Q3; nothing extra, nothing missing | Functional | TC-30.01 |
| AC-30.02 | Articles and revisions are clearly distinguished as two types | Given Q2 is a revision of A-PUB / When REV1 views the queue / Then Q2 is marked as a revision | Compare Q2 with Q1, Q3 (regular articles) | Q2 has a "revision" label / type and a link to the original article A-PUB; Q1, Q3 have a regular-article label; the two types cannot be confused | UI | TC-30.02 |
| AC-30.03 | Sorted by submission time, oldest first | Given Q1 submitted 09:00, Q2 09:30, Q3 10:00 / When opening the queue / Then the order is Q1, Q2, Q3 | 3 different submission times on the same day in JST | The display order is exactly Q1 → Q2 → Q3; an article resubmitted after rejection is ordered by its most recent submission time [ASSUMPTION] | Functional | TC-30.03 |
| AC-30.04 | Can be filtered by category | Given Q1 is in Society and Q3 is in Economy / When filtering by category Society / Then only Society articles remain | Filter in turn by Society, Economy, and a category with no waiting articles | Society: only Q1 and any revision in the same category; Economy: only Q3; empty category: empty list | Functional | TC-30.04 |
| AC-30.05 | Can be filtered by author | Given Q1, Q2 are REP1's and Q3 is REP2's / When filtering by author REP2 / Then only Q3 remains | Filtering by REP1 returns Q1 + Q2 | Filter REP2: exactly 1 item, Q3; filter REP1: exactly 2 items, Q1, Q2 | Functional | TC-30.05 |
| AC-30.06 | Articles outside the waiting statuses do not appear in the queue | Given A-DRAFT, A-APPR, A-PUB exist / When REV1 opens the queue / Then these 3 articles are not visible | 3 statuses: draft, approved, published | All 3 are absent; an article just approved (approved) disappears from the queue immediately after approval | State | TC-30.06 |
| AC-30.07 | Reporters, members, and anonymous users cannot view the review queue | Given Q1 is waiting / When REP1 (including the article owner), MEM-P, ANON open the queue or call the API / Then they are rejected | REP1 owns Q1 but has no review role | HTTP 403 for all 3; ADM1, SYS, REV1 can view it | Permission | TC-30.07 |

### US-31 · Preview Article
**As a** reviewer, **I want** to preview an article with exactly the reader's interface, **so that** I can check it before publishing.

**Priority:** P1 — supports the approval decision; an inaccurate preview can cause a wrong approval but does not corrupt data | **Depends on:** US-30, US-40, US-51

**Preconditions:**
- The actor is a reviewer, admin, or system-admin; the target article is in_review or the revision is rev_in_review.
- The sample article's content is longer than the anonymous preview, to distinguish the full version from the preview.

**Reference test data:**
- `Q1` (in_review, owner REP1, body of 900 display characters — the anonymous preview = 300 characters per US-40).
- A-PUB's revision: title changed, 1 paragraph changed, 1 paragraph unchanged compared with the currently published version.
- Checking devices: desktop and mobile (phone viewport).

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-31.01 | A reviewer can preview the full version of an article awaiting review | Given Q1 is in_review / When REV1 opens the full preview / Then the entire content is visible | Body of 900 display characters | All 900 characters are displayed, with no blur overlay / paywall; the layout matches the reader's article page | Functional | TC-31.01 |
| AC-31.02 | A reviewer can preview exactly the anonymous preview version | Given Q1 is 900 characters long / When REV1 switches to view-as-anonymous mode / Then only the preview part is visible | Preview limit = min(⌊900/3⌋, 300) = 300 characters (US-40) | Only the 300-character preview + blur overlay + sign-in / registration invitation are displayed; the remainder is not present in the returned HTML | Functional | TC-31.02 |
| AC-31.03 | The preview is correct on both desktop and mobile | Given Q1 is in_review / When REV1 previews it on desktop and on a mobile viewport / Then both display the corresponding reader interface correctly | 2 viewports: desktop and mobile | No layout breakage on either; content and metadata are identical, only the responsive presentation differs | UI | TC-31.03 |
| AC-31.04 | Previewing a revision shows a diff against the currently published version | Given A-PUB's revision changes the title and 1 paragraph / When REV1 opens the revision preview / Then the diff comparison is visible | 1 paragraph changed, 1 paragraph unchanged, title changed | The diff clearly marks additions / edits / deletions in the title and the changed paragraph; the unchanged paragraph is not marked | Functional | TC-31.04 |
| AC-31.05 | An unpublished article can be previewed by editorial staff, but readers accessing it receive 404 | Given Q1 is in_review / When REV1 opens the preview and ANON opens `/articles/{slug}` / Then REV1 can view it and ANON receives 404 | The same article, 2 actors | REV1: preview succeeds; ANON and MEM-P: HTTP 404, no content is revealed | Permission | TC-31.05 |
| AC-31.06 | The preview page blocks inline scripts via CSP | Given Q1 contains an inline script in its original content before sanitization / When REV1 opens the preview page / Then the script does not execute | Test content inserts a `<script>` and an `onclick` handler (already passed through sanitization, US-51) | The response has a Content Security Policy header blocking inline scripts; no code executes on the preview page | Security | TC-31.06 |
| AC-31.07 | Reporters, members, and anonymous users cannot open the editorial preview page | Given Q1 is in_review / When REP2, MEM-P, ANON call the editorial preview URL / API / Then they are rejected | REP1 is the article owner but also has no reviewer role [ASSUMPTION: the editorial preview is only for reviewers / admins / system-admins] | HTTP 403 (or 404 for ANON); the full content is not revealed | Permission | TC-31.07 |

### US-32 · Approve or Reject
**As a** reviewer, **I want** to approve or return an article with a reason, **so that** the reporter knows what to fix.

**Priority:** P0 — a wrong approval decision lets a substandard article be published | **Depends on:** US-30, US-31, US-14

**Preconditions:**
- The actor is a reviewer, admin, or system-admin; the target is in_review (article) or rev_in_review (revision).
- The article owner is ready to receive the rejection reason in their article list (US-24).

**Reference test data:**
- `Q1` (in_review, owner REP1), `Q-ADM` (in_review, owner ADM1 — to test self-approval), A-PUB's revision in rev_in_review (owner REP1).
- Sample rejection reason: `Ảnh đại diện thiếu nguồn`; boundary cases: empty reason, reason consisting only of whitespace.
- Forbidden actors: REP1 (even for their own article), MEM-P, ANON.

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-32.01 | Approving an in_review article changes it to approved | Given Q1 is in_review / When REV1 approves / Then Q1 becomes approved | Approval with no additional conditions | Status = `approved`; Q1 disappears from the review queue (US-30); ready to publish (US-33) or schedule (US-36) | State | TC-32.01 |
| AC-32.02 | Approving a rev_in_review revision changes it to rev_approved | Given A-PUB's revision is rev_in_review / When REV1 approves / Then the revision becomes rev_approved | The original article A-PUB remains published while waiting | Revision = `rev_approved`; A-PUB's currently published version is unchanged | State | TC-32.02 |
| AC-32.03 | Rejection requires a reason; an empty reason is blocked | Given Q1 is in_review / When REV1 rejects with an empty reason or whitespace only / Then the action is blocked | 2 boundary values: `` and `   ` (all whitespace) | Both attempts are rejected with an error requiring a reason; Q1 remains in_review and in the queue | Validation | TC-32.03 |
| AC-32.04 | Rejecting with a reason returns the article to draft and the owner sees the reason | Given Q1 is in_review / When REV1 rejects with reason `Ảnh đại diện thiếu nguồn` / Then Q1 returns to draft with the reason | Reason verbatim: `Ảnh đại diện thiếu nguồn` | Status = `draft` (there is no separate "rejected" status); REP1 sees exactly this reason in their article list (US-24) | State | TC-32.04 |
| AC-32.05 | Rejecting a revision returns the revision to rev_draft and the owner sees the reason | Given A-PUB's revision is rev_in_review / When ADM1 rejects it with a reason / Then the revision returns to rev_draft | The original article is currently published | Revision = `rev_draft`; the published A-PUB retains its content; REP1 sees the revision's rejection reason | State | TC-32.05 |
| AC-32.06 | An admin may approve their own article | Given Q-ADM was created by ADM1 and is in_review / When ADM1 approves it themselves / Then approval succeeds | Approving actor = article owner = ADM1 | Status = `approved`; the audit log records actor ADM1 for both the create / submit and approve actions; it is not blocked by a conflict-of-interest rule | Permission | TC-32.06 |
| AC-32.07 | A system-admin can also approve and reject | Given Q1 is in_review / When SYS approves; for another article SYS rejects with a reason / Then both actions succeed | 2 different in_review articles | Article 1 → approved; article 2 → draft with the reason | Permission | TC-32.07 |
| AC-32.08 | Reporters, members, and anonymous users cannot approve / reject, even their own article | Given REP1's Q1 is in_review / When REP1, MEM-P, ANON call the approve API and the reject API / Then they are rejected | REP1 is the article owner; try both APIs | HTTP 403 on every call; Q1 remains in_review; the rejection is written to the audit log | Permission | TC-32.08 |
| AC-32.09 | Articles outside the review-waiting statuses cannot be approved / rejected | Given the article is draft, approved, published / When REV1 calls the approve or reject API / Then it is blocked | 3 statuses outside in_review / rev_in_review | All 3 are rejected; status is unchanged; no duplicate approval decision is recorded for an already approved article | State | TC-32.09 |
| AC-32.10 | Both approval and rejection are written to the audit log, with the reason if any | Given REV1 approves Q1 and rejects another article with a reason / When SYS views the audit log / Then both records are present | Filter by each target | Approval record: actor REV1, approve action, successful result; rejection record: includes the reason verbatim (US-14) | Audit | TC-32.10 |

### US-33 · Publish Article
**As a** reviewer, **I want** to publish an approved article immediately, **so that** the article appears to readers.

**Priority:** P0 — the action that makes news public, together with slug locking and the immutable original publish timestamp | **Depends on:** US-32, US-36, US-42, US-45, US-46, US-53

**Preconditions:**
- The actor is a reviewer, admin, or system-admin; the article is approved (or the revision is rev_approved, or the article is unpublished for republishing).
- The sample article has a slug never published before (to test slug locking) and an article published before (to test preserving the original timestamp).

**Reference test data:**
- `P-NEW` (approved, owner REP1, slug `p-new`, never published), `A-UNPUB` (unpublished, original publish at `2026年11月20日 08:30`), A-PUB's rev_approved revision (original publish `2026年11月25日 10:00`).
- Forbidden actors: REP1 (even the owner of an approved article), MEM-P, ANON. Display check time: published at 09:05 JST.

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-33.01 | Publishing an approved article changes it to published | Given P-NEW is approved / When REV1 publishes it immediately / Then P-NEW becomes published | Published by REV1 | Status = `published`; the publisher recorded = REV1 | State | TC-33.01 |
| AC-33.02 | A just-published article appears on the home page and the category page | Given P-NEW has just been published / When ANON opens the home page and the article's category page / Then P-NEW is visible in the lists | P-NEW's category: Society | P-NEW appears in both lists, sorted newest first per US-42 | Functional | TC-33.02 |
| AC-33.03 | A just-published article appears in ranking and in title search | Given P-NEW has just been published / When searching by a keyword in P-NEW's title and opening the ranking page / Then the article is present per each list's rules | Title search per US-46; ranking per US-45 (only valid views count) | Title search returns P-NEW; P-NEW is eligible for ranking when it has valid views and is not excluded for being newly published | Functional | TC-33.03 |
| AC-33.04 | A just-published article is accessible via /articles/{slug} | Given P-NEW has slug `p-new` / When ANON opens `/articles/p-new` / Then the article page is displayed | Open directly by URL, not via a list | HTTP 200; displays the title, metadata, and the preview for ANON; MEM-P reads it in full per read permissions | Functional | TC-33.04 |
| AC-33.05 | The publish time and publisher are recorded and displayed in the correct format | Given REV1 publishes P-NEW at 09:05 JST on 30/11/2026 / When opening the article page / Then the publish date is displayed in the correct format | Publish time: 2026-11-30 09:05 JST | The page displays `2026年11月30日 09:05`; the DB stores published_at and published_by = REV1 | UI / Data | TC-33.05 |
| AC-33.06 | The first publish locks the slug | Given P-NEW has never been published, slug `p-new` / When it is published for the first time and then a slug edit is attempted / Then the slug is locked | Try editing the slug via the form and via the API after publishing (linked to AC-21.15) | The slug remains `p-new` in both ways; the URL is unchanged | Validation | TC-33.06 |
| AC-33.07 | Publishing is only possible from approved / rev_approved / unpublished | Given the article is draft, in_review, scheduled / When REV1 calls the publish-immediately API / Then it is blocked | 3 not-ready statuses; a scheduled article must wait for its scheduled time or have its schedule cancelled first | All 3 are rejected; status is unchanged; a scheduled article is not published early via this API | State | TC-33.07 |
| AC-33.08 | A reporter cannot publish, even their own approved article | Given REP1's P-NEW is approved / When REP1 calls the publish API / Then it is rejected | The article owner, but without the publish role | HTTP 403; the article remains approved; the rejection is written to the audit log | Permission | TC-33.08 |
| AC-33.09 | An admin may publish their own approved article | Given ADM1's article is approved (self-approved by ADM1, AC-32.06) / When ADM1 publishes / Then publishing succeeds | Publishing actor = article owner = ADM1 | Status = `published`; published_by = ADM1 in the DB and the audit log | Permission | TC-33.09 |
| AC-33.10 | Publishing a revision replaces the content and metadata, keeping the URL | Given A-PUB's rev_approved revision changes the title and content / When REV1 publishes the revision / Then the article page displays the new version at the old URL | Slug `a-pub` unchanged; URL `/articles/a-pub` | HTTP 200 at the old URL with the new title and content; no new URL is created; the revision is closed (no open revision remains) | State | TC-33.10 |
| AC-33.11 | Publishing a revision does not change the original publish time, only the update time | Given A-PUB's original publish is `2026年11月25日 10:00` / When the revision is published on 30/11/2026 / Then the original publish is preserved | Compare published_at before and after publishing the revision | published_at remains `2026年11月25日 10:00`; dateModified / update time = the time the revision was published; MEM-E's read permission (US-47) is still calculated from the original publish | Data | TC-33.11 |
| AC-33.12 | Republishing an unpublished article preserves the original publish time | Given A-UNPUB's original publish is `2026年11月20日 08:30` / When ADM1 republishes it on 30/11/2026 / Then the original publish is preserved | Republished by a different actor than the first publisher (ADM1 instead of REV1) | published_at remains `2026年11月20日 08:30`; the article reappears on the home page / category / search; a MEM-E whose expiry date is after 20/11 still reads it in full per US-47 | Data | TC-33.12 |
| AC-33.13 | Publishing is written to the audit log | Given REV1 publishes P-NEW / When SYS views the audit log / Then there is a publish record | Filter by target P-NEW | The record includes actor REV1, time, publish action, successful result (US-14) | Audit | TC-33.13 |


### US-34 · Unpublish Article
**As a** reviewer, **I want** to take down a published article, **so that** I can handle incorrect or infringing news.

**Priority:** P0 — taking down incorrect / infringing news must be thorough across the URL, lists, sitemap, signed URLs, and cache | **Depends on:** US-33, US-44, US-52, US-53, US-37

**Preconditions:**
- The actor is a reviewer, admin, or system-admin; the article is published.
- A control article has an open revision and an unlock window set (to test that they are preserved).

**Reference test data:**
- `A-PUB` (published, slug `a-pub`, has views in the ranking, present in the sitemap and search results).
- `A-REVOPEN` (published + rev_in_review revision + US-37 unlock window set).
- Sample reason: `Thông tin sai lệch cần đính chính`; boundaries: empty reason, whitespace-only reason. Forbidden actors: REP1 (article owner), MEM-P, ANON.

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-34.01 | Unpublishing requires a reason; an empty reason is blocked | Given A-PUB is published / When REV1 unpublishes with an empty reason or whitespace only / Then it is blocked | 2 boundary values: `` and `   ` | Both attempts are rejected with an error requiring a reason; A-PUB remains published, its URL still returns 200 | Validation | TC-34.01 |
| AC-34.02 | Unpublishing with a reason changes published → unpublished | Given A-PUB is published / When REV1 unpublishes with reason `Thông tin sai lệch cần đính chính` / Then the article becomes unpublished | The reason is stored verbatim | Status = `unpublished`; the reason is stored in the DB / audit log (AC-34.10) | State | TC-34.02 |
| AC-34.03 | After unpublishing, the article URL returns 404 for all readers and crawlers | Given A-PUB has just been unpublished / When ANON, MEM-P, MEM-E, CRAWLER open `/articles/a-pub` / Then all receive 404 | 4 reader types; editorial staff (REV1, ADM1) can still view it in the management area | HTTP 404 for all 4; no content or preview is revealed in the response | Functional | TC-34.03 |
| AC-34.04 | After unpublishing, the article disappears from the home page, category page, and lists | Given A-PUB has just been unpublished / When opening the home page, category page, and members' saved lists / Then A-PUB is no longer there | Saved lists per US-43: an unpublished article is hidden from saved lists | A-PUB is absent from all 3 places | Functional | TC-34.04 |
| AC-34.05 | After unpublishing, the article disappears from the ranking immediately | Given A-PUB is present in the 24-hour ranking table / When it is unpublished / Then the article leaves the ranking | Check immediately after unpublishing, without waiting for US-45's 10-minute (default) update cycle | Neither the 24-hour ranking nor the weekly ranking contains A-PUB | Functional | TC-34.05 |
| AC-34.06 | After unpublishing, the article disappears from title search, content search, and the sitemap | Given A-PUB has just been unpublished / When searching by title (US-46), searching by content (US-48, actor MEM-P), and opening `sitemap.xml` and the news sitemap / Then A-PUB is no longer there | The full-text index is removed on unpublish (US-48) | Neither search type returns A-PUB; the sitemap and news sitemap do not contain `/articles/a-pub` | Functional | TC-34.06 |
| AC-34.07 | After unpublishing, the server stops issuing signed URLs for the article's HTML file | Given A-PUB has just been unpublished / When the server processes a read request and when a new signed URL creation is attempted / Then no signed URL is issued anymore | A signed URL issued before unpublishing remains valid for at most 5 minutes (default, US-53) | No new signed URL is generated for A-PUB; the already-issued URL expires on its own within 5 minutes; unsigned bucket access still returns 403 | Security | TC-34.07 |
| AC-34.08 | After unpublishing, the article's rendered cache is cleared | Given the A-PUB page has a rendered copy in the shared cache / When it is unpublished and ANON reopens the URL / Then a 404 is received, not the old cached copy | Check immediately after unpublishing (US-52) | The response is a fresh 404; there is no 200 response from cache at any cache layer | Functional | TC-34.08 |
| AC-34.09 | Unpublishing preserves an open revision | Given A-REVOPEN has a rev_in_review revision / When REV1 unpublishes the original article / Then the revision keeps its status | Revision in rev_in_review; also check a revision in rev_draft at another unpublish | The revision remains rev_in_review (or rev_draft respectively), is not cancelled, and does not change status; it can still be processed further per the revision lifecycle | State | TC-34.09 |
| AC-34.10 | Unpublishing preserves the unlock window, but the unlock window has no effect while not published | Given A-REVOPEN has an unlock window set / When it is unpublished / Then the unlock setting is preserved but the article cannot be read freely | The unlock window has not yet expired at the time of unpublishing | The unlock configuration remains intact in the DB; ANON opening the URL receives 404 (not the full version); when republished while the unlock window is still valid, the unlock works again (US-37) | State | TC-34.10 |
| AC-34.11 | Only a published article can be unpublished; reporters and readers cannot unpublish | Given articles are draft, approved, unpublished, and A-PUB is published / When REV1 unpublishes the first 3 articles and REP1 / MEM-P / ANON unpublish A-PUB / Then all are rejected | REP1 is A-PUB's owner | The 3 wrong-status attempts are blocked, status unchanged; REP1, MEM-P, ANON receive HTTP 403 for A-PUB, the article remains published; the rejection is written to the audit log | Permission / State | TC-34.11 |
| AC-34.12 | Unpublishing is written to the audit log with the reason | Given REV1 unpublishes A-PUB with a reason / When SYS views the audit log / Then there is an unpublish record with the reason | Filter by target A-PUB | The record includes actor REV1, time, unpublish action, the reason verbatim, successful result (US-14) | Audit | TC-34.12 |

### US-36 · Schedule Publishing
**As a** reviewer, **I want** to set a future publish time for an approved article, **so that** the article goes live at the right time automatically.

**Priority:** P0 — publishing at the wrong time / duplicate publishing directly affects time-sensitive news | **Depends on:** US-32, US-33, US-14

**Preconditions:**
- The actor is a reviewer, admin, or system-admin; the article is approved or the revision is rev_approved.
- The system clock and display timezone are both in JST; the publish job can be tracked via the audit log.

**Reference test data:**
- `S-READY` (approved, owner REP1), A-PUB's rev_approved revision, `S-PAST` (approved, used to try a past time).
- Sample scheduled time: today 15:00 JST when it is currently 14:00 JST; past boundary: 1 minute before the current time; exact-time boundary: check the maximum delay of 1 minute (default).
- Forbidden actors: REP1 (article owner), MEM-P, ANON.

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-36.01 | Scheduling changes approved → scheduled | Given S-READY is approved / When REV1 sets a future scheduled time / Then the article becomes scheduled | Scheduled time: today 15:00 JST, currently 14:00 JST | Status = `scheduled`; the DB stores the scheduled time and the scheduler = REV1 | State | TC-36.01 |
| AC-36.02 | A time in the past cannot be selected | Given S-PAST is approved, currently 14:00 JST / When REV1 selects 13:59 JST the same day or yesterday / Then it is blocked | Boundaries: 1 minute in the past and 1 day in the past; selecting exactly the current time [ASSUMPTION: also treated as invalid because it must be in the future] | Both past attempts report an error; the article remains approved and no schedule is stored | Validation | TC-36.02 |
| AC-36.03 | The scheduled time is interpreted in JST | Given REV1 schedules 15:00 / When checking the stored schedule and the time the job runs / Then 15:00 is understood as 15:00 JST | Compare with UTC: 15:00 JST = 06:00 UTC | The schedule stores the correct JST point; the job does not publish at 15:00 UTC (9 hours off) | Data | TC-36.03 |
| AC-36.04 | A scheduled article is not displayed before its scheduled time | Given S-READY is scheduled for 15:00 JST / When ANON, MEM-P open its URL and lists at 14:59 JST / Then the article is not visible | Check the home page, category, search, and `/articles/{slug}` | The URL returns 404; the article is absent from every list / search / ranking / sitemap before the scheduled time | Functional | TC-36.04 |
| AC-36.05 | At the scheduled time the system auto-publishes, with a maximum delay of 1 minute (default) | Given S-READY is scheduled for 15:00 JST / When the clock passes 15:00 JST / Then the article automatically becomes published within 1 minute | Measure the actual appearance time: acceptable from 15:00:00 to 15:01:00 JST | Status = `published` and the URL returns 200 no later than 15:01 JST; the article appears on the home page / category / search as with manual publishing (US-33) | Time Boundary | TC-36.05 |
| AC-36.06 | The publisher of a scheduled article is recorded as the reviewer who set the schedule | Given REV1 schedules S-READY and REV2 is unrelated / When the publish job reaches the time / Then published_by = REV1 | The job runs automatically; nobody clicks publish | The DB and audit log record the publisher = REV1 (the scheduler), not "system" or REV2 | Data / Audit | TC-36.06 |
| AC-36.07 | The scheduled time can be changed before the scheduled time | Given S-READY is scheduled for 15:00 JST / When REV1 changes it to 16:30 JST at 14:30 JST / Then the new schedule takes effect | At 15:00 JST the article is not yet published; it publishes on the new schedule per AC-36.05 | The article does not publish at 15:00; status remains scheduled with the 16:30 scheduled time; it auto-publishes within 1 minute after 16:30 | State | TC-36.07 |
| AC-36.08 | Cancelling the schedule returns the article to approved | Given S-READY is scheduled / When REV1 cancels the schedule / Then the article returns to approved | Cancel before the scheduled time | Status = `approved`; the scheduled time is cleared; past the old scheduled time the article does not auto-publish; the article is ready for manual publishing or a new schedule | State | TC-36.08 |
| AC-36.09 | Cancelling a revision's schedule returns the revision to rev_approved | Given A-PUB's revision is rev_scheduled / When ADM1 cancels the schedule / Then the revision returns to rev_approved | The original article remains published with the old version | Revision = `rev_approved`; the currently published version is unchanged; past the old scheduled time the revision does not automatically replace the published version | State | TC-36.09 |
| AC-36.10 | Scheduling a revision: at the scheduled time the revision replaces the displayed version, preserving the original publish | Given A-PUB's rev_approved revision is scheduled / When the scheduled time arrives / Then the revision is published, replacing the old version | A-PUB's original publish is `2026年11月25日 10:00` | The content / metadata at `/articles/a-pub` changes to the revision; the URL and slug are preserved; the original published_at is unchanged (as in AC-33.11) | State | TC-36.10 |
| AC-36.11 | The publish job runs idempotently; it never publishes twice | Given S-READY reaches its scheduled time and the job is rerun / run twice in parallel / When both runs complete / Then the article is published only once | Simulate a job retry and a duplicate-schedule job [ASSUMPTION: the job can be triggered to rerun in tests] | Status changes scheduled → published exactly once; published_at has only 1 value; no duplicate version / publish record is created; the audit log does not contain 2 successful publishes for the same schedule | Reliability | TC-36.11 |
| AC-36.12 | If the job fails, it retries and writes to the audit log; the article is not left half-published | Given the publish job encounters a temporary error on its first run / When the job retries / Then the article is published on the retry or the error is recorded | Simulated error: DB / storage connection error on run 1, no error on run 2 | The audit log contains a job-error record (run 1) and a successful publish (retry); the article is not stuck in an intermediate state; there is no duplicate publish per AC-36.11 | Reliability / Audit | TC-36.12 |
| AC-36.13 | Reporters, members, and anonymous users cannot schedule / change / cancel a schedule | Given REP1's S-READY is approved and A-SCHED is scheduled / When REP1, MEM-P, ANON call the schedule and cancel-schedule APIs / Then they are rejected | REP1 is the article owner | HTTP 403 on every call; status and scheduled time are unchanged; the rejection is written to the audit log | Permission | TC-36.13 |
| AC-36.14 | Withdrawing a scheduled article to draft also cancels the schedule | Given REP1's A-SCHED is scheduled / When REP1 withdraws it to draft (US-21) / Then the schedule is cancelled along with it | Linked to AC-21.08, performed by the article owner instead of a reviewer cancelling the schedule | Status = `draft`; past the old scheduled time the article does not auto-publish; to go live again it must be submitted for review and approved again from the start | State | TC-36.14 |
| AC-36.15 | Scheduling, changing a schedule, and cancelling a schedule are all written to the audit log | Given REV1 schedules, changes the schedule, then ADM1 cancels the schedule for the same article / When SYS views the audit log / Then all 3 records are present | Filter by target S-READY | 3 records in time order, including the actor, the old / new scheduled time at the change, successful results (US-14) | Audit | TC-36.15 |

### US-37 · Unlock Content for a Time Window
**As a** reviewer, **I want** to let all readers read an article in full for a period of time (e.g. 12 hours or 1 day), **so that** I can attract readers with hot news while preserving the value of the premium plan.

**Priority:** P0 — unlocking with the wrong scope (site-wide / permanent) breaks the premium model; re-locking at the wrong time exposes paid content | **Depends on:** US-33, US-34, US-42, US-44, US-52

**Preconditions:**
- The actor setting the unlock is a reviewer, admin, or system-admin; the target article is one specific article, currently published or scheduled.
- No site-wide unlock configuration of any kind exists, for comparison.
- Check times can be controlled around the unlock window's start and end points.

**Reference test data:**
- `A-PUB` (published at 09:00 JST, slug `a-pub`), `A-SCHED` (scheduled, scheduled time 15:00 JST), `A-PUB2` (published, no unlock set — control), `A-UNPUB` (unpublished, with an unlock window set previously).
- Duration options: quick 12 hours, quick 24 hours, custom end time. Display label: `「期間限定で無料公開中」`; regular badge: `会員限定`.
- Actors forbidden to set an unlock: REP1 (even the article owner), MEM-P, MEM-F, ANON.

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-37.01 | Unlock is set per article only; there is no site-wide mode | Given ADM1 opens the unlock setup screen / When inspecting the scope of application / Then only 1 specific article can be selected | Try to find an option applying to the whole site / a whole category | No site-wide or category-wide option exists; setting it for A-PUB does not make A-PUB2 (not set) freely readable | Functional | TC-37.01 |
| AC-37.02 | No article can be unlocked permanently | Given REV1 sets an unlock for A-PUB / When trying to create a window with no end time / Then it is blocked | Missing end time; infinite duration | The system requires both a start time and an end time; an infinite unlock window cannot be saved | Validation | TC-37.02 |
| AC-37.03 | Only reviewers, admins, and system-admins can set / edit / cancel an unlock | Given A-PUB is published / When REP1, MEM-P, ANON call the set-unlock API / Then they are rejected | REP1 is A-PUB's owner | HTTP 403 for all 3; no unlock window is created; the rejection is written to the audit log; REV1, ADM1, SYS can set it | Permission | TC-37.03 |
| AC-37.04 | The start time defaults to the publish time | Given A-PUB was published at 09:00 JST / When REV1 opens the set-unlock form without editing the start time / Then start = 09:00 JST | Compare with A-PUB's published_at | The start field is pre-filled with exactly 09:00 JST; the unlock window takes effect immediately from publish if the default is kept | Data | TC-37.04 |
| AC-37.05 | For a scheduled article, the start defaults to the scheduled time and shifts automatically when the schedule changes | Given A-SCHED is scheduled for 15:00 JST, with an unlock set using the default start / When REV1 changes the schedule to 16:30 JST / Then the unlock start shifts to 16:30 JST | Applies when the start is at its schedule-based default value [ASSUMPTION: if the start has been edited manually, it does not shift automatically] | After the schedule change: unlock start = 16:30 JST; before 16:30 the article is not yet published, so the unlock is not yet in effect | Data | TC-37.05 |
| AC-37.06 | The quick 12-hour option sets exactly a 12-hour duration | Given A-PUB published at 09:00 JST / When REV1 selects the quick 12-hour option with the default start / Then the window is 09:00 → 21:00 JST the same day | 12-hour duration | The DB stores end = start + exactly 12 hours; at 21:00 JST the article re-locks per AC-37.10 | Data | TC-37.06 |
| AC-37.07 | The quick 24-hour option sets exactly a 24-hour duration | Given A-PUB published at 09:00 JST on 30/11 / When REV1 selects the quick 24-hour option / Then the window is 09:00 30/11 → 09:00 01/12 JST | 24-hour duration, crossing midnight | The DB stores end = start + 24 hours; the article is freely readable throughout the window, including after 00:00 | Data | TC-37.07 |
| AC-37.08 | A custom end time is accepted when valid and blocked when it is not later than the start time | Given REV1 sets a custom unlock / When entering end = start + 3 hours, then trying end = start and end before start / Then the first succeeds and the latter two are blocked | 3 boundary values: +3 hours, equal to start, before start | +3 hours: saved successfully with the exact window; end equal to or before start: error reported, not saved | Validation | TC-37.08 |
| AC-37.09 | During the unlock window, all readers and crawlers read the article in full | Given A-PUB is within its unlock window / When ANON, MEM-F, MEM-E, MEM-P, CRAWLER open `/articles/a-pub` / Then all read it in full | MEM-E has an original publish date after their plan expiry date (normally preview only per US-47) | All 5 types receive the full text, with no blur overlay and no paywall; the full content is present in the response for CRAWLER as for anonymous | Functional | TC-37.09 |
| AC-37.10 | During the unlock window, the 会員限定 badge is replaced by the label 「期間限定で無料公開中」 | Given A-PUB is within its unlock window and A-PUB2 is not / When ANON opens the home page, category page, and article page / Then A-PUB carries the unlock label and A-PUB2 keeps the regular badge | Check in both lists and the detail page | A-PUB: displays `「期間限定で無料公開中」` and does not display `会員限定`; A-PUB2: displays `会員限定` as in US-42 | UI | TC-37.10 |
| AC-37.11 | Before the unlock start time, the article remains restricted as usual | Given A-PUB's unlock window starts at 12:00 JST / When ANON and MEM-F open the article at 11:59 JST / Then they see only the preview | Boundary: 1 minute before the start | Only the preview per US-40 is displayed; the label is still `会員限定`; at exactly 12:00 JST it switches to full reading per AC-37.09 | Time Boundary | TC-37.11 |
| AC-37.12 | When the unlock window ends, the article automatically returns to restricted and the cache is refreshed at the right moment | Given the unlock window ends at 21:00 JST and the article page has the full version in the shared cache / When ANON opens the article from 21:00 JST onward / Then only the preview is visible | Check exactly at the end moment, without waiting for another cache cycle | Responses after 21:00 contain only the preview; the full part is no longer in the response / cache; the badge returns to `会員限定` | Time Boundary | TC-37.12 |
| AC-37.13 | Editing an unlock window takes effect and is written to the audit log | Given an unlock window is running until 21:00 JST / When ADM1 extends the end to 23:00 JST / Then the article remains freely readable until 23:00 | Edited while the article is published and within the window | At 21:30 ANON still reads it in full; at 23:00 it re-locks; the audit log has an unlock-window edit record with actor ADM1 and the old / new window (US-14) | Functional / Audit | TC-37.13 |
| AC-37.14 | Cancelling an unlock window re-locks the article immediately and is written to the audit log | Given A-PUB is within its unlock window / When REV1 cancels the unlock window / Then the article returns to restricted immediately | Cancelled in the middle of the window, before the end time | ANON reopening it sees only the preview; the label returns to `会員限定`; the full-version cache is refreshed; the audit log has an unlock-window cancellation record (US-14) | Functional / Audit | TC-37.14 |
| AC-37.15 | Setting an unlock window is written to the audit log | Given REV1 sets an unlock for A-PUB / When SYS views the audit log / Then there is a set-unlock-window record | Filter by target A-PUB | The record includes actor REV1, time, set-unlock-window action, and the set start and end times (US-14) | Audit | TC-37.15 |
| AC-37.16 | The unlock window is preserved through unpublish / republish and is effective only while published | Given A-UNPUB has a previously set unlock window still valid by the clock / When ADM1 republishes A-UNPUB within the unlock window / Then the article is freely readable immediately; when unpublished again it loses effect but the configuration remains | Sequence: unpublished (no effect, URL 404 per AC-34.10) → republish (in effect) → unpublish (loses effect, configuration preserved) | While unpublished: 404, not freely readable; republished within the window: ANON reads it in full + label `「期間限定で無料公開中」`; unpublished again: 404 and the unlock configuration is still in the DB | State | TC-37.16 |
| AC-37.17 | An unlock window for an unpublished article does not expose content | Given A-SCHED is scheduled, with an unlock set to start at its scheduled time / When ANON opens the URL before the scheduled time / Then a 404 is received and no content can be read | Before the scheduled time the article is not yet published (AC-36.04) | HTTP 404; no full content or preview in the response; the unlock only begins to take effect when the article becomes published | Security | TC-37.17 |

---

## Part 2 Summary

- **Epic 3 (6 stories):** US-20, US-21, US-22, US-23, US-24, US-25.
- **Epic 4 (7 stories):** US-30, US-31, US-32, US-33, US-34, US-36, US-37 (there is no US-35).
- Every AC has a corresponding suggested TC with a 1-1 mapping by the same number (AC-XX.YY ↔ TC-XX.YY), for direct testcase generation.
# ——— Part 3: Epic 5 & Epic 6 ———

> Origin: `~/workspace/user/files/user-stories.md`. Every "As a / I want / so that" statement and every number is kept unchanged from the original file; this part only makes them concrete as acceptance criteria (AC) from which test cases can be generated directly. No new decisions have been added; points not yet settled are clearly marked **[ASSUMPTION]** and listed again in the ASM section at the end of the document.
>
> Conventions shared across all of Part 3:
> - **Preview formula (US-40):** preview length = `min(⌊total characters / 3⌋, 300)` characters. "Total characters" = every visible character in the article body (paragraphs, subheadings, image captions), **not** counting HTML tags, HTML attributes, and **any whitespace characters** (spaces, tabs, line breaks). Counted by **grapheme cluster** (combined characters / emoji are not split in half).
> - **Sample actor plan states:** `anonymous`, `member_no_plan` (no plan yet), `member_pending` (plan pending confirmation), `member_active` (plan currently in effect), `member_expired` (plan expired), `member_cancelled` (plan cancelled). Editorial roles: `system-admin`, `admin`, `reviewer`, `reporter`.
> - **AC types:** `Functional`, `Negative` (negative / error cases), `Security`, `Boundary`, `Technical` (technical / infrastructure).
> - **Suggested TC:** test case codes correspond 1-1 with AC (AC-XX.YY ↔ TC-XX.YY); for the full TC range, see the Traceability Matrix at the end.

---

## Epic 5 — Reading News

### US-40 · Anonymous views a preview
**As an** anonymous, **I want** to read the beginning of every published article, **so that** I can decide whether to subscribe to keep reading.
**Priority:** P0 — this is the core paywall mechanism; a wrong preview = leaking locked content or losing the trial-reading experience. | **Depends on:** US-33 (publish), US-37 (unlock window), US-51 (sanitize), US-53 (private HTML files)
**Prerequisites:**
- The article is in `published` status; an article in another status returns 404 to readers and crawlers (per the article lifecycle in the original file).
- The article body has been sanitized (US-51) before the preview is cut.
- The actor has no login session (anonymous) or is a crawler (treated exactly as anonymous).
- The article is not in an unlock window (US-37), except AC-40.14, which checks that exception.

**Reference test data:**
- Actor: `anonymous`; sample crawler (any search-engine user-agent — no exception by user-agent/IP per US-44).
- Article A600: body of exactly **600 visible characters** (not counting whitespace/HTML) → preview of **200 characters**.
- Article A900: body of exactly **900 characters** → preview of **300 characters**.
- Article A3000: body of exactly **3,000 characters** → preview of **300 characters** (capped by the 300 ceiling, not 1,000).
- Article A90: body of exactly **90 characters** → preview of **30 characters**.
- Article A0: body of **0 visible characters** (empty or containing only HTML tags/whitespace); Article A1: body of exactly **1 character**.
- Article A-WS: body interspersed with spaces, tabs, line breaks, and HTML tags / attributes — these components must not be counted in the total.
- Article A-EMOJI: body containing emoji / combined characters (multi-code-point grapheme clusters) located exactly at the cut point.
- Article A-SENT: body with sentence-ending marks `。` `！` `？` at a position before the cut limit; Article A-NOSENT: no sentence-ending mark within the cut limit.
- Article A-MEDIA: has images and a table located after the cut point; has an open HTML tag (for example `<p>`, `<strong>`) spanning the cut point.
- A unique locked-section marker string (marker) placed immediately after the cut point, for example a sentence that appears only in the locked section, used to search in the response in AC-40.11.

| ID | Criterion | Given/When/Then | Specific data & boundaries | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-40.01 | Fully display the public parts outside the body | Given a `published` article / When anonymous opens `/articles/{slug}` / Then they see the title, metadata, and featured image in full | Article A600 | HTTP 200; the title, metadata, and featured image appear in full in the returned HTML and are not cut by the preview formula | Functional | TC-40.01 |
| AC-40.02 | Preview formula: 600 → 200 | Given article A600 / When anonymous reads / Then the displayed body section is exactly 200 characters | Total = 600; ⌊600/3⌋ = 200; min(200, 300) = 200 | The number of visible characters in the preview (not counting whitespace/HTML) = exactly **200** | Boundary | TC-40.02 |
| AC-40.03 | Preview formula: 900 → 300 | Given article A900 / When anonymous reads / Then the preview is exactly 300 characters | Total = 900; ⌊900/3⌋ = 300; min(300, 300) = 300 | The number of visible characters in the preview = exactly **300** | Boundary | TC-40.03 |
| AC-40.04 | Preview formula: 3,000 → 300 (ceiling) | Given article A3000 / When anonymous reads / Then the preview is capped at 300, not 1,000 | Total = 3,000; ⌊3000/3⌋ = 1,000; min(1,000, 300) = 300 | The number of visible characters in the preview = exactly **300** | Boundary | TC-40.04 |
| AC-40.05 | Preview formula: short article 90 → 30 | Given article A90 / When anonymous reads / Then the preview is exactly 30 characters | Total = 90; ⌊90/3⌋ = 30; min(30, 300) = 30 | The number of visible characters in the preview = exactly **30** | Boundary | TC-40.05 |
| AC-40.06 | 0-character and 1-character articles | Given article A0 / A1 / When anonymous reads / Then the preview is empty / at most 0 characters, without error | A0: ⌊0/3⌋ = 0 → preview of 0 characters. A1: ⌊1/3⌋ = 0 → preview of 0 characters | HTTP 200 for both; A0's preview is empty; A1's preview has **0 characters** of body; no 500 error | Boundary | TC-40.06 |
| AC-40.07 | Do not count whitespace and HTML in the total character count | Given article A-WS with the same number of visible characters as A600 but with added tabs/line breaks/tags/attributes / When the preview is calculated / Then the preview length is unchanged | Visible characters = 600; whitespace and markup added arbitrarily | The preview is still exactly **200 visible characters**; recounting after removing HTML tags, attributes, and all whitespace gives 200 | Functional | TC-40.07 |
| AC-40.08 | Count by grapheme, do not split combined characters in half | Given article A-EMOJI with a grapheme cluster (emoji) at the cut point position / When the preview is cut / Then the cluster is either entirely inside the preview or removed entirely | The cut point falls in the middle of a grapheme cluster | The preview contains no orphaned code points / replacement characters (U+FFFD) from being split in half; the total count by grapheme matches the formula limit | Boundary | TC-40.08 |
| AC-40.09 | The cut point retreats to the nearest sentence-ending mark | Given article A-SENT with `。`/`！`/`？` before the limit / When cut / Then the preview ends at the nearest sentence-ending mark within the limit | Limit per the formula = N characters; the nearest sentence-ending mark is at a position < N | The preview ends exactly at that sentence-ending mark; preview length ≤ N; the last character of the preview is one of `。` `！` `？` | Functional | TC-40.09 |
| AC-40.10 | If there is no sentence-ending mark, cut exactly at the limit and add `…` | Given article A-NOSENT / When cut / Then the preview is cut exactly at the limit and ends with `…` | No `。`/`！`/`？` in the first N characters | The length of the preview content section = exactly N characters; the last displayed character is `…` | Functional | TC-40.10 |
| AC-40.11 | The locked section does not appear anywhere in the response | Given an article with a unique marker located after the cut point / When anonymous loads the page / Then the marker does not exist in the entire response | Marker placed immediately after the cut point of A600 | Searching (search) for the marker in: the returned HTML, the RSC payload, client component props, JSON-LD → **0 results** everywhere; the body after the cut point is completely absent | Security | TC-40.11 |
| AC-40.12 | HTML after cutting is valid; content after the cut point is removed | Given article A-MEDIA with an open tag spanning the cut point, and images and a table after the cut point / When the preview is rendered / Then open tags are closed, and the images/table do not appear | Sample open tags: `<p>`, `<strong>`; images and `<table>` placed after the cut point | The preview HTML parses without error / with no dangling tags; there is no `<img>` / `<table>` tag from the section after the cut point in the response | Functional | TC-40.12 |
| AC-40.13 | At the end of the preview there is a blur overlay and a login / subscribe CTA | Given anonymous reads the preview / When they scroll to the end of the displayed section / Then they see a blur overlay and an invitation to log in / subscribe | The CTA points to `/login` and `/subscribe` | A blur overlay element exists at the end of the preview; there are links to exactly `/login` and `/subscribe` | Functional | TC-40.13 |
| AC-40.14 | Crawler = anonymous; the only exception is the unlock window | Given the same article / When a crawler (any user-agent) loads the page / Then it receives exactly the preview as anonymous. Given an article currently in a US-37 unlock window / When anonymous or a crawler loads it / Then they read it in full | Crawlers have no exception by user-agent or IP; the article is unlocked per US-37 | The response for the crawler matches anonymous's preview (including the marker check in AC-40.11); for an article in an unlock window: the entire body appears, with no paywall blur overlay/CTA | Security | TC-40.14 |

### US-41 · Premium reader reads the entire article
**As a** member with a plan currently in effect, **I want** to read every published article in full, **so that** I receive the full value of the plan I paid for.
**Priority:** P0 — the core benefit of a paid plan; wrongly blocking someone who has paid is the most serious reader-side error. | **Depends on:** US-40, US-47, US-16 (plan status looked up in the DB on every request)
**Prerequisites:**
- The article is in `published` status.
- Reading rights are checked against the plan data in the database on every request (per US-16), not based on information stored in the session or token.
- The actor is logged in with a defined role and plan status.

**Reference test data:**
- Actor: `member_active`; editorial roles `system-admin`, `admin`, `reviewer`, `reporter`.
- Control actors: `member_no_plan`, `member_pending` (preview only — checked in US-40/US-47, not repeated here except in AC-41.04).
- Article A3000 (3,000 characters) to clearly distinguish full (3,000) from preview (300).
- Mid-use status change scenario: a plan currently in effect expires or is cancelled (US-16) while the member is using the service.

| ID | Criterion | Given/When/Then | Specific data & boundaries | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-41.01 | Member with a plan currently in effect reads in full | Given `member_active` / When they open published article A3000 / Then they see the entire body | Total body = 3,000 characters | The number of visible characters = exactly **3,000**; the marker at the end of the article (the last character) appears in the response | Functional | TC-41.01 |
| AC-41.02 | No blocking overlay for someone entitled to read in full | Given `member_active` / When they read an article / Then there is no blur overlay and no paywall CTA | Any published article | No blur overlay element / paywall CTA block for `/login` `/subscribe` exists in the page | Functional | TC-41.02 |
| AC-41.03 | Editorial roles read every article in full | Given in turn `system-admin`, `admin`, `reviewer`, `reporter` / When they open a published article / Then they read it in full | 4 editorial roles × article A3000 | All 4 actors receive the full **3,000 characters**, with no blocking overlay | Functional | TC-41.03 |
| AC-41.04 | Member with no plan / pending plan receives preview only | Given `member_no_plan` and `member_pending` / When they open article A3000 / Then they receive only a preview like anonymous | Preview per the US-40 formula = 300 characters | The number of visible characters = exactly **300** for both actors; the locked-section marker does not appear in the response | Negative | TC-41.04 |
| AC-41.05 | A plan expiring mid-use applies from the next request | Given `member_active` is reading in full / When the plan transitions to expired (US-16) / Then from the next request reading rights apply per US-47 | Expiry occurs between two consecutive requests | Request after the expiry time: articles with an original publish date ≤ the expiry date remain full; newer articles are preview only (per US-47) | Functional | TC-41.05 |
| AC-41.06 | A plan cancelled mid-use applies from the next request | Given `member_active` is reading in full / When an admin cancels the plan (US-16) / Then from the next request it is treated as a plan expired on the cancellation date **[CONFIRMED 2026-12-01 — ASM-03]** | Cancellation date = the date the cancellation is performed | Requests after cancellation follow the US-47 rule with the expiry date = the cancellation date | Functional | TC-41.06 |
| AC-41.07 | Reading rights are looked up in the DB on every request, not from an old session/token | Given a member logged in while the plan was in effect, with the session/token still valid / When the plan's status is changed in the DB / Then the next request immediately reflects the new status | No re-login, no new token issued | The reading result in the next request matches the plan's current status in the DB, not the status at login time | Technical | TC-41.07 |

### US-42 · Browse news by category
**As a** reader, **I want** to view the home page and category pages, filter by sub-topic, and paginate, **so that** I can find news I am interested in.
**Priority:** P1 — the main news-browsing surface, but it does not touch locked content; errors mainly affect content discovery. | **Depends on:** US-33 (publish), US-37 (unlock label)
**Prerequisites:**
- There are articles in many statuses (`draft`, `in_review`, `approved`, `scheduled`, `published`, `unpublished`, `deleted`) in the same category to check status filtering.
- Lists are taken from metadata in the database; article HTML files are not loaded.

**Reference test data:**
- Actor: `anonymous` (lists are public to all readers).
- Sample category with ≥ 3 sub-topics; enough `published` articles for ≥ 2 pages of pagination.
- Sample articles: 1 article currently in an unlock window (US-37), the rest restricted normally.
- Articles with different publish times to check newest-first ordering.

| ID | Criterion | Given/When/Then | Specific data & boundaries | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-42.01 | The home page and category pages display article lists | Given there are `published` articles / When the home page and a category page are opened / Then the articles appear in the corresponding lists | The article belongs to the correct category for the page | The article appears on the home page and on its category page; it does not appear on another category page | Functional | TC-42.01 |
| AC-42.02 | Only `published` articles appear | Given articles in the statuses `draft`, `in_review`, `approved`, `scheduled`, `unpublished`, `deleted` / When a list is opened / Then none of those articles appear | 6 statuses that are not `published` | The number of non-`published` articles appearing in the list = **0** | Negative | TC-42.02 |
| AC-42.03 | Sorted newest first | Given many `published` articles with different publish times / When a list is opened / Then the order is descending by publish time | At least 3 articles, with clearly distinct publish times | The display order matches descending publish-time order, with the newest article first | Functional | TC-42.03 |
| AC-42.04 | The 会員限定 badge is always displayed for restricted articles | Given a `published` article not in an unlock window / When it is displayed in a list / Then it has the 会員限定 badge | Applies to every actor, including those entitled to read in full | The `会員限定` badge appears on every restricted item in the list | Functional | TC-42.04 |
| AC-42.05 | An article in an unlock window displays a label instead of the badge | Given an article currently in a US-37 unlock window / When it is displayed in a list / Then the label 「期間限定で無料公開中」 replaces the 会員限定 badge | Article unlocked per US-37 | The item displays the label `「期間限定で無料公開中」` and does **not** display the `会員限定` badge | Functional | TC-42.05 |
| AC-42.06 | Filter by sub-topic | Given a category with ≥ 3 sub-topics / When one sub-topic is selected / Then only articles belonging to that sub-topic appear | Filter 1 of ≥ 3 sub-topics | Every item in the result belongs to the selected sub-topic; articles belonging to other sub-topics = 0 | Functional | TC-42.06 |
| AC-42.07 | List pagination | Given the number of `published` articles exceeds one page's size / When moving between pages / Then the following pages can be viewed, with no duplicates / no omissions | Enough articles for ≥ 2 pages | The union of the pages = the entire set of `published` articles in the filter scope; the intersection of any two pages = empty | Functional | TC-42.07 |
| AC-42.08 | Lists are taken from DB metadata, article HTML files are not loaded | Given a `published` article / When a list page is loaded / Then the server does not read the article's content HTML file | Monitor storage/CDN access while rendering the list | The number of content HTML file reads while rendering the list = **0**; items consist only of metadata (title, sapo, category, date, featured image) | Technical | TC-42.08 |

### US-43 · Reading tools
**As a** reader, **I want** to save articles, share links, and change the font size (標準 / 大), **so that** I can read comfortably and read again later.
**Priority:** P1 — auxiliary reading utilities; they do not affect the paywall, but saving articles is a reason to register an account (US-03). | **Depends on:** US-01 (login), US-34 (unpublish)
**Prerequisites:**
- There is a `published` article to save / share / change the font size of.
- There are an `anonymous` actor and logged-in actors in various plan states.

**Reference test data:**
- Actors: `anonymous`; `member_no_plan` (every member can save articles — **[CONFIRMED 2026-12-01 — ASM-04]**), `member_active`, `member_expired`, `member_cancelled`.
- Article S1: `published`, saved, then `unpublish`ed (US-34).
- Font sizes: exactly two levels as in the original — `標準` and `大`.

| ID | Criterion | Given/When/Then | Specific data & boundaries | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-43.01 | Anonymous clicking save article is redirected to login | Given `anonymous` is reading a `published` article / When they click save article / Then they are redirected to the login page | Login path `/login` | Navigation to `/login`; the article is **not** saved (with no session there is no saved list) | Negative | TC-43.01 |
| AC-43.02 | A logged-in member can save an article | Given a logged-in member / When they click save on a `published` article / Then the article appears in the saved list | Sample actors: `member_no_plan`, `member_active`, `member_expired`, `member_cancelled` | All 4 plan states save successfully; the article appears in the saved list of exactly that account **[CONFIRMED 2026-12-01 for the scope "every member" — ASM-04]** | Functional | TC-43.02 |
| AC-43.03 | A saved article that is unpublished is hidden from the saved list | Given article S1 is in the saved list / When S1 is unpublished (US-34) / Then S1 is no longer displayed in the saved list | Unpublish per US-34 (reason required, URL returns 404) | The number of times S1 appears in the saved list after unpublishing = **0** | Functional | TC-43.03 |
| AC-43.04 | Sharing copies the article URL | Given a reader has a `published` article open / When they use the share function / Then the article URL is copied | URL in the form `/articles/{slug}` | The copied content = exactly the URL of the currently open article (`/articles/{slug}`) | Functional | TC-43.04 |
| AC-43.05 | Change the font size to 大 | Given a reader is reading an article / When they select font size `大` / Then the body is displayed at a size larger than 標準 | Two levels: `標準`, `大` | The font size applied to the body changes according to the `大` selection; the content and reading rights do not change | Functional | TC-43.05 |
| AC-43.06 | Change the font size back to 標準 | Given the size is currently `大` / When `標準` is selected again / Then the body returns to the default size | The `標準` level is the default | The body font size returns to the `標準` level | Functional | TC-43.06 |
| AC-43.07 | Reading tools do not change content reading rights | Given `anonymous` or a member with preview-only rights / When they use save/share/change font size / Then the content received is still the preview per US-40 | Article A3000, preview = 300 characters | The number of body characters displayed is still = **300**; the locked-section marker does not appear | Security | TC-43.07 |
| AC-43.08 | The saved list contains only the account's own articles | Given two members A and B, where A has saved an article / When B views their own saved list / Then they do not see the article A saved (unless B also saved it) | 2 independent accounts | B's list does not contain A's save record | Security | TC-43.08 |

### US-44 · SEO for paywalled articles
**As a** content manager, **I want** paywalled articles to still be understood correctly by search engines, **so that** organic traffic increases without being considered cloaking.
**Priority:** P1 — affects organic traffic and the risk of being considered cloaking; does not directly affect readers. | **Depends on:** US-40 (crawler = anonymous), US-33/US-34 (publish/unpublish events), US-37 (unlock)
**Prerequisites:**
- The article is in `published` status, with full metadata: title, image, author, `datePublished`, `dateModified`, category, sapo.
- There are a restricted article and an article in an unlock window to compare the JSON-LD.

**Reference test data:**
- Actor: crawler (treated as `anonymous`, US-40).
- Article SEO-LOCK: `published`, currently restricted. Article SEO-FREE: `published`, currently in a US-37 unlock window.
- Locked-section marker (as in US-40) to check that the JSON-LD does not contain the full `articleBody`.
- Sitemap events: publish, unpublish, publish a revision, delete an article.

| ID | Criterion | Given/When/Then | Specific data & boundaries | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-44.01 | NewsArticle JSON-LD has all required fields | Given a `published` article / When the JSON-LD tag in the page is read / Then it has the title, image, author, `datePublished`, `dateModified`, category | Check each field against the article's metadata | The JSON-LD parses; the fields `headline` (title), image, author, `datePublished`, `dateModified`, category all exist and match the metadata in the DB | Functional | TC-44.01 |
| AC-44.02 | JSON-LD does not contain the full articleBody | Given a restricted article with a marker in the locked section / When the JSON-LD is read / Then the marker does not appear | Marker placed after the preview cut point (US-40) | Searching for the marker in the JSON-LD = **0 results**; the JSON-LD does not contain the full body text under any field | Security | TC-44.02 |
| AC-44.03 | Restricted article: isAccessibleForFree false + hasPart points to the paywall | Given article SEO-LOCK / When the JSON-LD is read / Then `isAccessibleForFree: false` and `hasPart.cssSelector` points to a paywall notice element that actually exists in the page | Sample `cssSelector`: `.article-paywall` | `isAccessibleForFree` = `false`; `hasPart` exists; the `cssSelector` value matches an element actually present in the page's HTML | Functional | TC-44.03 |
| AC-44.04 | Article in an unlock window: isAccessibleForFree true, no hasPart | Given article SEO-FREE / When the JSON-LD is read / Then `isAccessibleForFree: true` and there is no `hasPart` | Article in a US-37 unlock window | `isAccessibleForFree` = `true`; the `hasPart` field is completely absent from the JSON-LD | Functional | TC-44.04 |
| AC-44.05 | Has title, meta description from the sapo, OG/Twitter card, canonical | Given a `published` article / When the `<head>` is read / Then all meta tags are present | `meta description` taken from the article's sapo | `title` exists; `meta description` = the sapo; there are Open Graph and Twitter card tags; there is a `link rel="canonical"` pointing to exactly the article's URL | Functional | TC-44.05 |
| AC-44.06 | The sitemap contains only published articles | Given an article repository with many statuses / When `sitemap.xml` and the news sitemap are read / Then only URLs of `published` articles appear | Control statuses: `draft`, `scheduled`, `unpublished`, `deleted` | The number of URLs belonging to non-`published` articles in both sitemaps = **0** | Negative | TC-44.06 |
| AC-44.07 | The sitemap updates in response to lifecycle events | Given an article changes status / When it is published, unpublished, published as a revision, deleted / Then the sitemap immediately reflects the corresponding change | 4 events: publish (add), unpublish (remove), publish a revision (update the article's entry), delete (remove) | After each event, querying the sitemap gives a result matching the article's new status; an unpublished/deleted article no longer has a URL in the sitemap | Functional | TC-44.07 |
| AC-44.08 | Crawlers receive preview only, with no exception by user-agent/IP | Given the same restricted article / When the page is loaded with different crawler user-agents and from different IPs / Then every response is a preview like anonymous | ≥ 2 different crawler user-agents | Every response: the number of body characters = exactly the US-40 preview limit; locked-section marker = 0 results (as in AC-40.11) | Security | TC-44.08 |
| AC-44.09 | An unpublished article returns 404 to crawlers | Given an article in a status other than `published` / When a crawler opens the article URL / Then it receives 404 | Every status other than `published` | HTTP **404** for crawlers and for readers (matching the lifecycle rule in the original file) | Negative | TC-44.09 |

### US-45 · Access ranking
**As a** reader, **I want** to view the most-read articles by 24 hours and by week, **so that** I can keep up with the news people are paying attention to.
**Priority:** P1 — a discovery feature on the home page; wrong figures do not leak content but undermine trust in the home page. | **Depends on:** US-33/US-34 (publish/unpublish), US-42 (display on the home page/category pages)
**Prerequisites:**
- The article page view counting mechanism is running; the system clock can be controlled to simulate 1-hour / 24-hour / 7-day windows.
- There are actors in editorial roles and known bots to check exclusion.
- Configuration thresholds (default): at most **1 view / article / hour / visitor**, the home page displays **top 4**, the ranking updates at least **every 10 minutes**.

**Reference test data:**
- Actors: ordinary visitors (anonymous/member), editorial actors (`reporter`…), known bots (bot user-agents in the known list).
- Articles R1…R5 `published` with views spread per the scenario; article R-U then unpublished; article R-D then deleted.

| ID | Criterion | Given/When/Then | Specific data & boundaries | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-45.01 | Each visitor counts at most 1 view / article / hour | Given one visitor opens the same article many times within the same 1 hour / When the system counts / Then it records only 1 view for that article in that hour | Same visitor, same article, ≥ 2 opens within 1 hour (default) | The article's counter increases by exactly **1** after the opens within the same hour | Boundary | TC-45.01 |
| AC-45.02 | A view in the next hour is counted additionally | Given a visitor was already counted for 1 view in the previous hour / When the visitor opens the article again in the next hour / Then 1 more view is counted | Two opens more than 1 hour apart | The counter increases by another **1** (total 2 for two different hours) | Boundary | TC-45.02 |
| AC-45.03 | Views by editorial roles are not counted | Given an actor `system-admin`/`admin`/`reviewer`/`reporter` opens an article / When the system counts / Then no view is recorded | 4 editorial roles | The article's counter does not increase after an open by any editorial role | Negative | TC-45.03 |
| AC-45.04 | Known bots are not counted | Given a known bot opens an article / When the system counts / Then no view is recorded | User-agent belonging to the known bot list | The article's counter does not increase | Negative | TC-45.04 |
| AC-45.05 | There are two rankings: 24 hours and 7 days | Given there are views inside and outside the windows / When the rankings are viewed / Then the 24h ranking counts only views in the most recent 24 hours, and the weekly ranking counts only views in the most recent 7 days | Views placed at: within 24h, 3 days ago, 8 days ago | The 24h ranking excludes the views from 3 days ago and 8 days ago; the 7-day ranking excludes the view from 8 days ago and keeps the view from 3 days ago | Functional | TC-45.05 |
| AC-45.06 | The home page displays top 4 | Given there are ≥ 5 `published` articles with views / When the home page is opened / Then the ranking displays exactly the 4 most-read articles | **Top 4 (default)** | The number of articles in the ranking on the home page = exactly **4**; order descending by views within the window | Functional | TC-45.06 |
| AC-45.07 | Category pages have their own category ranking | Given articles belong to many categories and have views / When a category page is opened / Then that page's ranking ranks only articles belonging to that category | ≥ 2 categories | Every article in the category page's ranking belongs to exactly that category; articles from other categories = 0 | Functional | TC-45.07 |
| AC-45.08 | The ranking updates at least every 10 minutes | Given new views arise / When waiting until the update cycle / Then the ranking reflects the new figures within the 10-minute limit | Update cycle **≤ 10 minutes (default)** | After at most 10 minutes from the new view, the ranking's order/figures have reflected that view | Technical | TC-45.08 |
| AC-45.09 | An unpublished or deleted article disappears from the ranking immediately | Given article R-U / R-D is present in the ranking / When the article is unpublished or deleted / Then the article disappears from every ranking immediately, without waiting for the 10-minute cycle | Unpublish per US-34; deletion per the article lifecycle | Immediately after the event: the number of times R-U / R-D appears in the 24h ranking, the 7-day ranking, and category rankings = **0**; only `published` articles remain ranked | Negative | TC-45.09 |
### US-46 · Search articles by title
**As a** reader (including anonymous), **I want** to search for articles by keyword in the title, **so that** I can find old news again or follow a topic.
**Priority:** P0 — title search is open to everyone including anonymous (settled in Q27); the "title only, not content" boundary is a security boundary with US-48. | **Depends on:** US-33 (publish), US-40 (reading rights when opening an article)
**Prerequisites:**
- The article repository includes `published` articles and articles in other states, with titles containing the test keyword in various positions.
- There is an article where the keyword appears only in the **content**, not in the title (to test AC-46.02).

**Reference test data:**
- Actors: all actors including `anonymous`, `member_no_plan`, `member_pending`, `member_active`, `member_expired`, `member_cancelled`, editorial roles.
- Japanese keywords with no word-separating spaces (a continuous character string in the title).
- Article T-HIT: the keyword is in the title. Article T-BODY: the keyword is only in the article body. Article T-DRAFT: the keyword is in the title but the article is not yet published.

| ID | Criterion | Given/When/Then | Specific data & boundaries | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-46.01 | Everyone can search by title | Given each actor in the sample list / When searching for a keyword present in the title of a `published` article / Then the article appears in the results | 7 actor groups (anonymous → editorial) | All 7 groups receive article T-HIT in the results; HTTP 200 for every actor | Functional | TC-46.01 |
| AC-46.02 | Searches only in the title, not in the content | Given article T-BODY has the keyword only in the body / When searching by title using that keyword / Then T-BODY does not appear | The keyword is absent from the title of T-BODY | Number of times T-BODY appears in the results = **0** for every actor (including premium/editorial — they use US-48 for content) | Security | TC-46.02 |
| AC-46.03 | Supports Japanese without relying on spaces | Given a Japanese title is a continuous string with no spaces / When searching with a substring of the title / Then the article is found | Keyword = a substring in the middle of the Japanese title | T-HIT appears in the results even though the keyword does not match any word/space boundary | Functional | TC-46.03 |
| AC-46.04 | Returns only published articles | Given article T-DRAFT has the keyword in the title but is not yet published / When searching by title / Then T-DRAFT does not appear | States other than `published` | Number of results belonging to non-`published` articles = **0** | Negative | TC-46.04 |
| AC-46.05 | Results contain only public metadata, no content excerpt | Given search results are returned / When reading each item / Then the item includes only the title, sapo, category, date, and cover image | Check for article body content markers in the results response | The item contains no excerpt of the article body; body-section markers = 0 results in the response | Security | TC-46.05 |
| AC-46.06 | Filter by category and time range | Given the results include articles in many categories / published at many times / When applying filters / Then only articles matching both conditions appear | Filter: 1 category + 1 defined time range | Every item belongs to the selected category and has a publish date within the selected range; items outside the range = 0 | Functional | TC-46.06 |
| AC-46.07 | Paginate results | Given the number of results exceeds one page / When moving between pages / Then the entire set of results can be viewed, with no duplicates/omissions | Number of results sufficient for ≥ 2 pages | The union of the pages = the entire result set; the intersection between pages = empty | Functional | TC-46.07 |
| AC-46.08 | Sort newest first | Given many articles match the keyword / When viewing the results / Then the order is descending by publish time | At least 3 matching articles, with distinct publish times | The result order matches descending publish-time order | Functional | TC-46.08 |
| AC-46.09 | Reading rights when opening an article from the results still follow the reading-rights table | Given `anonymous` finds a restricted article / When opening the article from the results / Then they receive only a preview per US-40 | Article A3000, preview = 300 characters | Number of body characters when opened = **300**; finding the article does not grant any additional reading rights | Security | TC-46.09 |

### US-47 · Read old articles after the plan has expired
**As a** member whose plan has expired, **I want** to continue reading in full all articles that were published while my plan was in effect, **so that** I do not lose rights to content I have paid for.
**Priority:** P0 — paid-for rights of an expired member; comparing against the wrong original publish date will either strip purchased rights, or grant new articles for free. | **Depends on:** US-40, US-41, US-16 (plan expiry / cancellation date), US-33 (original publish date does not change when publishing a revision / republishing)
**Prerequisites:**
- The member has a plan history from which the expiry date can be determined; reading rights are looked up in the DB on every request (US-16).
- There are articles with original publish dates in the positions: before, exactly equal to, and after the expiry date.
- There is an article for which a revision was published / which was republished after the expiry date but whose original publish date is before the expiry date.

**Reference test data:**
- Actor: `member_expired` with plan expiry date = day E (a specific fixed date in the test data).
- Actor: `member_cancelled` with cancellation date = day C — treated as expiring at C **[CONFIRMED 2026-12-01 — ASM-03]**.
- Multi-cycle actor: a member with ≥ 2 past plan cycles with different expiry dates; take the **latest** expiry date.
- Article P-BEFORE: original publish < E. Article P-EQUAL: original publish = exactly E (boundary `≤`). Article P-AFTER: original publish > E.
- Article P-REPUB: original publish < E, a revision was published and/or it was unpublished and then republished at a time > E.

| ID | Criterion | Given/When/Then | Specific data & boundaries | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-47.01 | Articles originally published before the expiry date can be read in full | Given `member_expired` (expired on day E) / When opening article P-BEFORE / Then they read it in full | Original publish < E; article equivalent to A3000 | Number of body characters displayed = the entirety; no blocking overlay | Functional | TC-47.01 |
| AC-47.02 | The boundary of exactly the expiry date can still be read in full (≤) | Given `member_expired` / When opening article P-EQUAL / Then they read it in full | Original publish = exactly day E; the comparison is **≤** | P-EQUAL displays the entire body, not a preview | Boundary | TC-47.02 |
| AC-47.03 | Articles originally published after the expiry date show only a preview | Given `member_expired` / When opening article P-AFTER / Then they receive only a preview per US-40 | Original publish > E; 3,000-character article → preview 300 | Number of characters displayed = exactly **300**; locked-section markers do not appear in the response | Boundary | TC-47.03 |
| AC-47.04 | Comparison is by the ORIGINAL publish date, not by the revision publish | Given article P-REPUB has original publish < E but the revision was published at a time > E / When `member_expired` opens the article / Then they still read it in full | Revision publish time > E; original publish < E (per US-33, publishing a revision does not change the original publish) | The article is displayed in full; the system does not use the revision time to cut rights | Functional | TC-47.04 |
| AC-47.05 | Comparison is by the ORIGINAL publish date, not by republishing after unpublish | Given article P-REPUB was once unpublished and then republished at a time > E / When `member_expired` opens the article / Then they still read it in full | Republishing keeps the original publish time unchanged (US-33) | The article is displayed in full after republishing | Functional | TC-47.05 |
| AC-47.06 | Multiple plan cycles: take the latest expiry date | Given a member has ≥ 2 past cycles with expiry dates E1 < E2 / When opening an article with original publish in the interval (E1, E2] / Then they read it in full | Cycle 1 expired E1; cycle 2 expired E2 (latest) | Articles with original publish ≤ E2 are read in full, including articles with original publish > E1 | Boundary | TC-47.06 |
| AC-47.07 | Newer articles display a renewal invitation instead of a sign-up invitation | Given `member_expired` / When opening article P-AFTER and seeing the preview / Then the CTA at the end of the preview is an invitation to **renew**, not an invitation to sign up anew | Distinguish from the CTA for anonymous in AC-40.13 (`/login`, `/subscribe`) | The CTA block of P-AFTER contains a renewal invitation; it does not display verbatim the sign-up invitation intended for people who have no plan | Functional | TC-47.07 |
| AC-47.08 | A cancelled plan is treated as expiring on the cancellation date [CONFIRMED 2026-12-01 — ASM-03] | Given `member_cancelled` with cancellation date C / When opening an article with original publish ≤ C and an article with original publish > C / Then they respectively read it in full and see only a preview | Effective expiry date = cancellation date C **[CONFIRMED 2026-12-01 — ASM-03]** | Article ≤ C: in full; article > C: preview per the exact US-40 formula | Boundary | TC-47.08 |
| AC-47.09 | An expired member is not allowed content search | Given `member_expired` / When calling the US-48 content search API / Then they are rejected with 403 (they can only search by title under US-46) | Per note ⁶ of the permission matrix | HTTP **403** for content search; title search still HTTP 200 | Security | TC-47.09 |

### US-48 · Search articles by content (premium and editorial)
**As a** member with a plan in effect, or a person in an editorial role (system admin, admin, reviewer, reporter), **I want** to search for articles by keyword across the entire article content, **so that** I can look up detailed information in the archive.
**Priority:** P0 — a premium feature distinguishing the paid plan (settled in Q27), and at the same time the most dangerous locked-content leak surface if permissions/the index are wrong. | **Depends on:** US-40 (locked content boundary), US-46 (title search for everyone), US-51 (index from sanitized HTML), US-33/US-34 (publish/unpublish events)
**Prerequisites:**
- A full-text index (FTS5 on SQLite in development) is created on the server from sanitized HTML.
- There is an article where the keyword appears only in the body; there is an article that was unpublished/deleted after having been indexed.
- Actors include both the group with rights and the group without rights to test both sides.

**Reference test data:**
- Actors with rights: `member_active`, `system-admin`, `admin`, `reviewer`, `reporter`.
- Actors without rights: `anonymous`, `member_no_plan`, `member_pending`, `member_expired`, `member_cancelled`.
- Article C-HIT: the keyword is only in the body (not in the title). Article C-TITLE: the keyword is in both the title and the body.
- Japanese keywords not dependent on spaces; the body passage around the keyword serves as the expected excerpt.

| ID | Criterion | Given/When/Then | Specific data & boundaries | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-48.01 | The group with rights can use content search | Given in turn `member_active` and the 4 editorial roles / When searching for a keyword present in the body / Then they receive results | 5 actors with rights | HTTP 200 for all 5; article C-HIT appears in the results of all 5 | Functional | TC-48.01 |
| AC-48.02 | People without rights do not see the content search option | Given `anonymous`, `member_no_plan`, `member_pending`, `member_expired`, `member_cancelled` / When using the search interface / Then there is no option to search by content | 5 actors without rights | The content search option is absent from the interface of all 5 actors | Negative | TC-48.02 |
| AC-48.03 | People without rights calling the API directly get 403 | Given an actor without rights / When calling the content search API directly / Then the server rejects it | 5 actors without rights; checked at the server, not based on hiding the button | HTTP **403** for all 5; the response contains no excerpt or index data; the rejected operation is recorded in the audit log (per the general rules of the permission matrix) | Security | TC-48.03 |
| AC-48.04 | Searches in both the title and the full text of the content | Given article C-HIT (keyword only in the body) and C-TITLE (keyword in title + body) / When an actor with rights searches for the keyword / Then both articles appear | Unique keyword, controlled positions of occurrence | Both C-HIT and C-TITLE are in the results | Functional | TC-48.04 |
| AC-48.05 | Results have an excerpt around the keyword, with the keyword bolded (highlighted) | Given an actor with rights / When viewing the results / Then each item has an excerpt containing the keyword and the keyword is marked prominently | The excerpt is taken around the keyword's position in the body | The item contains the text passage around the keyword; the keyword in the excerpt is wrapped in a highlight element (e.g. `<mark>` or equivalent) | Functional | TC-48.05 |
| AC-48.06 | Supports Japanese without relying on spaces | Given a Japanese body is a continuous string / When searching with a substring in the middle of a sentence / Then the article is found | Keyword = a substring that does not match any word/space boundary | C-HIT (Japanese version) appears in the results | Functional | TC-48.06 |
| AC-48.07 | Returns only published articles; category/time filters; pagination; sort | Given a repository with many states/categories/times / When searching with filters / Then the results include only `published` articles matching the filters, are paginated, and can be sorted by relevance or newest | Filters: category + time range; sort: relevance / newest | Non-`published` items = 0; every item matches the filters; moving between pages has no duplicates/omissions; changing the sort parameter changes the order according to exactly the chosen criterion | Functional | TC-48.07 |
| AC-48.08 | The index is created on publish (including publishing a revision) | Given a new article / When the article is published / Then the article can be found by content. Given a revision has a new keyword / When the revision is published / Then searching by the new keyword finds the article | The index is created on the server from sanitized HTML at publish time; development uses SQLite FTS5 | Before publish: content search does not find the article. After publish: the article is found. After publishing the revision: the new keyword is found, replaced old content is removed from the index | Technical | TC-48.08 |
| AC-48.09 | The index is removed on unpublish or delete | Given an article is currently indexed / When the article is unpublished or deleted / Then content search no longer finds the article | Unpublish per US-34; delete per the article lifecycle | After the event: number of results containing the article = **0** for every actor with rights | Technical | TC-48.09 |
| AC-48.10 | The index and excerpts never leak to people without rights | Given a restricted article has a marker in the locked section, and the marker is also a keyword findable by an actor with rights / When an actor without rights accesses it through every route (UI, content search API, US-46 title search API) / Then no route returns the marker/excerpt | The marker lies after the US-40 preview cut point | Every response for an actor without rights: marker = 0 results, no content excerpt; the content API returns 403 (AC-48.03), title search returns no excerpt (AC-46.05) | Security | TC-48.10 |

---

## Epic 6 — Content storage & infrastructure (technical requirements)

### US-50 · Separate metadata and content
**As a** developer, **I want** metadata to reside in the database while HTML content resides on a CDN, **so that** lists load quickly and content is served via the CDN.
**Priority:** P0 — foundational architecture for all of Epic 5; inconsistent metadata↔HTML will cause an article to appear in lists but be unreadable (or vice versa). | **Depends on:** US-20 (create article), US-53 (storage service / signed URL)
**Prerequisites:**
- The development environment uses SQLite for metadata; the CDN is simulated by a local folder using the same interface as the real CDN.
- All content reads/writes go through a single storage service.
- There is a scenario to force a write error on one side (DB or HTML file) to test consistency.

**Reference test data:**
- Actors: `reporter` (creates/saves articles), `anonymous` (reads lists).
- Article M1: complete metadata (title, slug, category, sub-topic, sapo, cover image + alt + caption, author, keywords, estimated reading time) + HTML content file; the DB only keeps the key/path to the file.
- Error scenarios: HTML file write succeeds but DB write fails, and vice versa.

| ID | Criterion | Given/When/Then | Specific data & boundaries | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-50.01 | Metadata is stored in the DB, content is stored as a separate HTML file | Given article M1 is created / When checking where it is stored / Then the metadata resides in the database, the body resides in an HTML file, and the DB only keeps the key/path to the file | Development: SQLite | A DB query shows all of M1's metadata fields and the file key; DB columns/tables do **not** contain the full HTML text of the body; the HTML file exists at the stored key | Technical | TC-50.01 |
| AC-50.02 | DB access goes through an abstraction layer / ORM | Given the business codebase / When changing the DB configuration at the abstraction layer / Then the business logic does not have to be modified to run on a different DB | Development uses SQLite through an abstraction/ORM | The business layer contains no SQLite-specific queries outside the abstraction layer (checked by code review / running the same business test suite on an alternative DB configuration if available) | Technical | TC-50.02 |
| AC-50.03 | The simulated local CDN uses the same interface as the real CDN | Given the development environment / When reading/writing content through the storage service / Then operations go through a local folder with the same interface (put/get/delete by key) as the real CDN | A local folder acts as the CDN | Put/get/delete operations by key succeed through the same interface; changing the storage destination does not change the business code calling the service | Technical | TC-50.03 |
| AC-50.04 | Content reads/writes go only through a single storage service | Given any flow needing article content (reading an article, preview, US-48 index) / When executed / Then it all goes through the single storage service | Check the read paths: article page, US-40 preview, US-48 index creation | No flow reads HTML files directly outside the storage service (checked by storage access logs / code review) | Technical | TC-50.04 |
| AC-50.05 | If saving fails on one side, the other side is not updated (DB-side error) | Given the HTML file write succeeds but writing the metadata to the DB fails (forced error) / When saving the article / Then the final state has no new metadata pointing to the new file as if the save had succeeded | Force a DB write error after the file write | The article does not appear with new metadata; the next read returns the consistent state from before the save (no half-written DB record) | Negative | TC-50.05 |
| AC-50.06 | If saving fails on one side, the other side is not updated (file-side error) | Given the metadata is prepared for update but the HTML file write fails (forced error) / When saving the article / Then the metadata is not updated to the new state | Force an HTML file write error | The metadata in the DB keeps the values from before the save; the file key in the DB does not point to a non-existent file | Negative | TC-50.06 |
| AC-50.07 | Article lists do not need to read HTML files thanks to the separated storage | Given an article has been published / When loading the home page/category / Then the list is rendered only from DB metadata | Linked to AC-42.08 | Number of HTML file reads when rendering the list = **0**; the list's load time/size does not depend on the body size | Technical | TC-50.07 |

### US-51 · Sanitize HTML
**As a** system admin, **I want** HTML content to be filtered (sanitized), **so that** malicious code (XSS) inserted into articles is blocked.
**Priority:** P0 — the XSS barrier for all displayed content; insufficient sanitization will execute malicious code in the browsers of readers and reviewers (see also CSP in US-31). | **Depends on:** US-20/US-21 (save content), US-40 (preview is created from sanitized HTML)
**Prerequisites:**
- Sanitization runs **on save** according to a list of allowed tags and attributes (allowlist).
- There is an article containing sample malicious payloads and an article containing valid markup per the allowlist for two-sided comparison.

**Reference test data:**
- Actors: `reporter` (saves an article containing payloads), `anonymous` (reads the result).
- Sample payloads: `<script>` tag, `onclick` event attribute (and similar event handlers), `javascript:` URL in a link.
- Sample valid content: paragraphs, subheadings, images, tables, safe links — tags/attributes belonging to the allowlist.

| ID | Criterion | Given/When/Then | Specific data & boundaries | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-51.01 | Sanitization is applied on save, not only on display | Given a reporter saves an article containing a payload / When reading back the saved HTML file through the storage service / Then the payload has already been removed in the saved version | Check the stored HTML file, not only the rendered HTML | The saved file contains no `<script>`, `onclick`, `javascript:` (search = 0 results) | Security | TC-51.01 |
| AC-51.02 | Script tags are removed | Given the content contains `<script>...</script>` / When saved / Then the tag and the script content are removed from the saved version | Sample script payload | Saved version: number of `<script>` tags = **0**; the valid text content around it remains | Security | TC-51.02 |
| AC-51.03 | Event handlers are removed | Given the content contains an event attribute such as `onclick` on a valid tag / When saved / Then the event attribute is removed, the valid tag remains | Sample: a tag with `onclick`; extend to similar event handlers (`on*`) | Saved version: no attribute beginning with `on` attached to an event remains; the tag and its text content remain | Security | TC-51.03 |
| AC-51.04 | javascript: URLs are removed | Given a link has an href of the form `javascript:...` / When saved / Then the dangerous URL is removed from the saved version | Sample href `javascript:` | Saved version: searching for the string `javascript:` in URL attributes = 0 results | Security | TC-51.04 |
| AC-51.05 | Valid content per the allowlist is preserved intact | Given an article contains valid markup (paragraphs, subheadings, images, tables, safe links) / When saved / Then the allowed tags/attributes are still intact when displayed | Comparison with AC-51.02…04 | The article displays all of the valid components entered; sanitization does not lose valid content | Functional | TC-51.05 |
| AC-51.06 | Tags/attributes outside the allowlist are removed | Given the content contains a tag or attribute not in the allowed list / When saved / Then the part outside the allowlist is removed according to the allowlist policy | Choose a sample tag and attribute not in the configured allowlist | The saved version does not contain that tag/attribute outside the allowlist | Security | TC-51.06 |
| AC-51.07 | Previews are created from sanitized HTML | Given an article contains payloads in both the part before and the part after the cut point / When anonymous reads the preview (US-40) / Then the preview contains no payload | Preview = output cut from the sanitized version | Preview HTML: `<script>`, `onclick`, `javascript:` all = 0 results | Security | TC-51.07 |
| AC-51.08 | The preview cut result is re-checked before rendering | Given the cut result of US-40 (open tags are closed again) / When preparing to render / Then the HTML after cutting is re-checked for validity/safety before being returned | Linked to AC-40.12 | The returned HTML parses validly, has no dangling tags, and no payload reappears after the cutting step | Technical | TC-51.08 |

### US-52 · Cache by reading rights
**As a** reader, **I want** to always see the correct version and the correct portion of content according to my rights, **so that** I do not read old news, removed news, or see content I have no right to.
**Priority:** P0 — a wrong cache here means leaking locked content through a shared cache or displaying a removed article; it is a security error, not just a display error. | **Depends on:** US-40/US-41 (two content versions), US-33/US-34/US-37 (events that refresh/delete the cache)
**Prerequisites:**
- The article page is rendered according to the viewer's rights on **every request**.
- There is a shared cache (Next.js full route cache, ISR, CDN edge) in the serving path to test cross-actor leakage.
- Clocks/events are controllable: publish a new version, unpublish, delete, end of the unlock window.

**Reference test data:**
- Actors: `member_active` (full version) and `anonymous` (preview version) accessing the same URL consecutively.
- Article K1 `published` is restricted; a revision of K1 is published to test refresh ≤ 1 minute.
- Article K2 is unpublished / deleted; article K3's US-37 unlock window ends.

| ID | Criterion | Given/When/Then | Specific data & boundaries | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-52.01 | The article page is rendered by rights on every request | Given the same article URL / When `member_active` and `anonymous` access it in turn / Then each actor receives the correct version according to their rights | Reversing the access order (active first / anonymous first) gives the same result | Active receives the entire body; anonymous receives exactly the US-40 preview; neither actor receives the other actor's version | Security | TC-52.01 |
| AC-52.02 | Responses containing full content use Cache-Control: private, no-store | Given `member_active` reads an article / When checking the headers of the response containing the full content / Then the headers follow the correct policy | Mandatory header: `Cache-Control: private, no-store` | The header value of the full response matches `private, no-store`; this response does not appear in the shared cache (full route cache / ISR / CDN edge) | Security | TC-52.02 |
| AC-52.03 | The preview version is allowed to be cached in common | Given `anonymous` reads an article / When checking the cache / Then the preview response may reside in the shared cache | The preview contains no locked content (AC-40.11) | The preview is served from the shared cache on a repeated request while the content is still the correct preview; it contains no locked-section marker | Technical | TC-52.03 |
| AC-52.04 | Cache keys distinguish the preview version and the full version | Given two content versions of the same URL / When checking the cache keys / Then the two versions have different keys | Same article, two reading-rights variants | The cache key of the preview variant ≠ the cache key of the full variant; there is no common key containing both | Technical | TC-52.04 |
| AC-52.05 | Publishing a new version: the article page and lists update within 1 minute | Given article K1 is displaying the old version / When a new version (publish / publish a revision) occurs / Then within 1 minute the article page and lists display the new version | Limit of **1 minute (default)** from the publish event | At the point ≤ 1 minute after publish: the article page displays the new content/metadata; the lists (US-42) display the new metadata | Technical | TC-52.05 |
| AC-52.06 | Unpublish: related caches are deleted immediately | Given article K2 is present in caches (article page, lists, ranking, search) / When K2 is unpublished / Then all related caches are deleted immediately | "Immediately" = immediately after the event, without waiting for natural cache expiry | The next request to K2's URL returns **404**; K2 is absent from cached lists/ranking/search | Security | TC-52.06 |
| AC-52.07 | Deleting an article: related caches are deleted immediately | Given an article is present in caches / When the article is deleted (moved to the holding table) / Then related caches are deleted immediately | Delete per the article lifecycle | The next request to the article URL returns **404**; the article is absent from every cached surface | Security | TC-52.07 |
| AC-52.08 | End of the unlock window: the cache is refreshed immediately, the article returns to being restricted | Given article K3 is within its unlock window and the full version is being served to anonymous / When the unlock window ends / Then the cache is deleted/refreshed at the correct moment and anonymous has only the preview again | Unlock expiry per US-37 | Immediately after the end time: anonymous receives the US-40 preview (locked-section marker = 0 in the response); the badge/label returns to the restricted state | Security | TC-52.08 |

### US-53 · Protect HTML files with a private bucket + signed URL
**As a** system admin, **I want** full HTML files to be accessible only via short-lived signed URLs created by the server, **so that** no one can read an entire article by opening a CDN link.
**Priority:** P0 — this is the final protection layer for full HTML files; leaking a signed URL or having a public bucket leaks all locked content regardless of a correct preview. | **Depends on:** US-50 (storage service), US-34 (stop issuing URLs on unpublish), US-40/US-41 (server renders after fetching the HTML)
**Prerequisites:**
- The bucket containing HTML is **private**; the development environment simulates the same mechanism with a local folder + signature.
- The signing key resides in an environment variable / secret manager, not hard-coded.
- Signed URL lifetime: **5 minutes (default)**.

**Reference test data:**
- Actors: any client (including `member_active`) attempting to access an HTML file directly; the server is the only party that creates signed URLs.
- File H1: the full HTML of a `published` article. Images in the article: public files on the CDN (comparison).
- Dev simulation scenarios: access without a signature → 403; expired signed URL → rejected.

| ID | Criterion | Given/When/Then | Specific data & boundaries | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-53.01 | Private bucket: access without a signature returns 403 | Given a direct URL to file H1 on the bucket / When a client accesses it without a signature / Then it is rejected | Also applies to the simulated dev environment | HTTP **403**; the response does not contain the article's HTML content | Security | TC-53.01 |
| AC-53.02 | Only the server can create a signed URL, with a 5-minute lifetime | Given a valid article-reading flow / When the server needs the HTML / Then the server itself creates a signed URL with a 5-minute lifetime to fetch the file | Lifetime of **5 minutes (default)** | The signed URL has an expiry parameter corresponding to 5 minutes from creation; within the lifetime, the server can fetch the file (HTTP 200 on the server→bucket path) | Technical | TC-53.02 |
| AC-53.03 | The signing key is taken from an environment variable / secret manager | Given the system configuration / When checking the source of the signing key / Then the key resides in env/secret manager, not hard-coded in the source | Review the source and the deployment configuration | No hard-coded signing key value is found in the source; if the key is missing in env, the signing flow does not silently operate with a default key | Security | TC-53.03 |
| AC-53.04 | A signed URL is never sent to the client, even premium | Given `member_active` successfully reads a full article / When checking all data the client receives / Then nowhere contains a signed URL | Check: HTML, RSC payload, client component props, JSON-LD, headers, client-side network responses | Searching for signed URL patterns / signature parameters in all client-side data = **0 results**; the client only receives HTML rendered by the server | Security | TC-53.04 |
| AC-53.05 | The server itself renders after fetching the HTML with a signed URL | Given a valid article-reading request / When the server processes it / Then the server uses a signed URL to fetch the HTML and then renders the response itself for the client | The client does not call the bucket itself | The response to the client is the rendered page; there is no step requiring the browser to download the HTML file from the bucket | Technical | TC-53.05 |
| AC-53.06 | Unpublish or delete: the server stops issuing signed URLs immediately | Given an article is currently `published` / When the article is unpublished or deleted / Then the server no longer creates new signed URLs for that article | Unpublish per US-34; delete per the lifecycle | After the event: every article-reading request returns 404 and no new URL signing occurs for the article (checked via signing logs) | Security | TC-53.06 |
| AC-53.07 | An issued signed URL expires according to the 5-minute lifetime | Given a signed URL has been issued for H1 / When reusing that URL after the lifetime / Then it is rejected | Reuse time > 5 minutes after issuance | Access using the expired URL is rejected (403 or an equivalent expiry error in the dev simulation); within 5 minutes the server can use it (AC-53.02) | Boundary | TC-53.07 |
| AC-53.08 | Images in the article are public, not via signed URL | Given an article has images in the body / When a client loads an image / Then the image is directly accessible without a signature | Public images on the CDN (settled in Q22) | The image URL returns HTTP 200 without signature parameters; the image URL appears normally in the rendered page | Functional | TC-53.08 |
| AC-53.09 | The dev simulation has the same 403 / expiry mechanism | Given the development environment (local folder + signature) / When repeating the no-signature and expired-signature scenarios / Then the results are the same as in the real environment | Two scenarios: no signature; expired signature | No signature → **403**; expired → rejected; valid signature within its lifetime → the server can read the file | Technical | TC-53.09 |

---
## Table of Finalized Decisions Converted into Testable Rules (DEC-01…DEC-27)

Each decision Q1–Q27 in the "Finalized" section of the original file is converted into exactly one verifiable rule. The "Related Stories" column shows where the rule is concretized into ACs in Parts 1–3 of this document set.

| ID | Testable Rule (a single idea, verifiable) | Related Stories |
|---|---|---|
| DEC-01 | The preview for anonymous users = 1/3 of each article's content by character count, up to a maximum of 300 characters ("300 words" is interpreted as 300 characters): a 600-character article → preview 200; a 3,000-character article → preview 300. | US-40 |
| DEC-02 | A reporter can edit only articles they created themselves; an API call to edit another reporter's article is rejected by the server with 403. | US-21 |
| DEC-03 | A reporter cannot delete an article that is `published`: the button is disabled with an explanation and the API returns 403. | US-22 |
| DEC-04 | An admin cannot create / edit / lock another admin's account; only a system admin can perform those operations. | US-10, US-12 |
| DEC-05 | The system allows multiple system admins; the first system admin account is created by seed, and the system always retains at least one active system admin. | US-10, US-15 |
| DEC-06 | Editing an article that is `published` must go through a revision that is reviewed; the currently displayed version remains unchanged until the revision is published. | US-21, US-32, US-33 |
| DEC-07 | Only the individual plan (電子版スタンダード, monthly or yearly cycle) is in scope; the 無料会員 plan and the 法人・チームプラン plan do not appear in the plan registration flow. | US-06 |
| DEC-08 | An admin can view system admin accounts in read-only form: no editing, locking, password change, role change, or deletion. | US-12 |
| DEC-09 | The system supports scheduled publishing (JST, cannot select a time in the past, automatically publishes with a delay of at most 1 minute (default)). | US-36 |
| DEC-10 | Content HTML files are protected by a private bucket + short-lived signed URLs generated by the server; unsigned access returns 403. | US-53 |
| DEC-11 | An article with a paywall has full SEO as per US-44: the NewsArticle JSON-LD does not contain the full `articleBody`, and `isAccessibleForFree` correctly reflects the restricted/unlocked state. | US-44 |
| DEC-12 | There are no permanently free articles: every full read that does not require a plan must fall within a time-limited unlock window for that individual article. | US-37, US-40 |
| DEC-13 | Plan payments are processed manually by an admin (no payment gateway yet); the cycle consists only of monthly or yearly. | US-06, US-16 |
| DEC-14 | Crawlers receive only a preview identical to that of anonymous users, with no exceptions by user-agent or IP. | US-40, US-44 |
| DEC-15 | Content unlocking applies only on a per-article basis; there is no site-wide unlock mode. | US-37 |
| DEC-16 | A member whose plan has expired can read in full any article whose original publish date ≤ the expiry date; newer articles receive only a preview. | US-47 |
| DEC-17 | When a reporter's account is deleted, their articles go into a holding table and are physically deleted after 30 days. | US-17, US-25 |
| DEC-18 | A reporter who wants to edit an `approved` / `scheduled` article must withdraw the article back to `draft` (the schedule is cancelled), edit it, and then submit it for review again from the beginning. | US-21 |
| DEC-19 | An admin may approve and publish articles they created themselves. | US-32, US-33 |
| DEC-20 | The slug is locked after the first publish; all subsequent edits/publishes cannot change the slug. Format (decided 2026-11-30): `{category}-{words}-{8-character public id}`, composed by the system and following category / words until the first publish. | US-20, US-21, US-33 |
| DEC-21 | Unpublishing does not cancel an open revision and does not cancel the article's unlock window; both remain unchanged when the article is published again. | US-34, US-37 |
| DEC-22 | Images in articles are public on the CDN, accessible without a signed URL. | US-53 |
| DEC-23 | An unpublished article returns HTTP 404 at the article's URL. | US-34 |
| DEC-24 | An admin can view the audit log (together with a system admin); reviewers, reporters, members, and anonymous users cannot view it. | US-14 |
| DEC-25 | The system does not require MFA at this stage, including for admins. | US-01 |
| DEC-26 | Access ranking (US-45) and search (US-46, US-48) are both within the development scope. | US-45, US-46, US-48 |
| DEC-27 | Search by title: everyone, including anonymous users. Search by content: only members with a currently effective plan and editorial roles; anyone else calling the API receives 403. | US-46, US-48 |

## Table of Assumptions Requiring Confirmation (ASM-01…ASM-04)

All four are confirmed: ASM-01/02 on 2026-11-30, ASM-03/04 on 2026-12-01.

The assumption content from the original file is kept unchanged. The "Impact if Changed" column clearly states what must be revised in this story/AC set if the official decision differs from the assumption.

| ID | Assumption (kept unchanged from the original file) | Stories / ACs Relying on It | Impact if Changed |
|---|---|---|---|
| ASM-01 | **[CONFIRMED 2026-11-30 — yes]** **US-17:** when a reporter's account is deleted, **their currently published articles** are also unpublished and moved into the holding table. (Alternative: only unpublished articles are moved into the holding table, and published articles are retained.) | US-17 (Part 2) | If the alternative is chosen: a deleted reporter's `published` articles are **not** unpublished, remain visible to readers, and remain in ranking/search/sitemap — the ACs of US-17 must be revised, and the state-based exclusion ACs in US-42, US-45, US-46, US-48 do not change, but the expected data for the "reporter deleted" scenario changes (the article remains `published`). |
| ASM-02 | **[CONFIRMED 2026-11-30 — yes]** **US-17:** if a reporter is locked, their articles remain unchanged; the schedules of a locked / deleted reviewer still run. | US-17 (Part 2), US-36 | If changed: locking/deleting an editorial account would entail a change in article state or cancellation of schedules — ACs in US-17 and US-36 must be added/revised, and the cascading impact on US-42/US-45 (articles disappearing from lists/ranking) must be re-checked if articles are removed accordingly. |
| ASM-03 | **[CONFIRMED 2026-12-01 — yes]** **Reading rights table:** a plan cancelled by an admin is treated as a plan that expired on the cancellation date. | US-41 (AC-41.06), US-47 (AC-47.08) | If changed (for example, cancellation = immediate loss of all rights, including for old articles): AC-47.08 and AC-41.06 must be rewritten — `member_cancelled` would receive only a preview for **every** article regardless of the original publish date; DEC-16 would not apply to the cancellation case; the reference test data of US-47 (actor `member_cancelled`, date C) would be removed. |
| ASM-04 | **[CONFIRMED 2026-12-01 — yes]** **US-43:** every member, including those without a plan, can save articles. | US-43 (AC-43.02) | If changed (for example, only members with a plan can save): AC-43.02 must narrow the set of actors who can save successfully; `member_no_plan` / `member_pending` / `member_expired` / `member_cancelled` (depending on the decision) would move into the rejected/redirected group, like anonymous users in AC-43.01. |

## Traceability Matrix

Each story → number of ACs → corresponding TC ID range. TCs carry the same number as ACs (AC-XX.YY ↔ TC-XX.YY) to allow two-way traceability from story → AC → test case.

| Story | Name | Number of ACs | TC ID Range |
|---|---|---|---|
| US-40 | Anonymous users view a preview | 14 | TC-40.01 … TC-40.14 |
| US-41 | Premium readers read an article in full | 7 | TC-41.01 … TC-41.07 |
| US-42 | Browse news by category | 8 | TC-42.01 … TC-42.08 |
| US-43 | Reading tools | 8 | TC-43.01 … TC-43.08 |
| US-44 | SEO for articles with a paywall | 9 | TC-44.01 … TC-44.09 |
| US-45 | Access ranking table | 9 | TC-45.01 … TC-45.09 |
| US-46 | Search articles by title | 9 | TC-46.01 … TC-46.09 |
| US-47 | Read old articles after a plan expires | 9 | TC-47.01 … TC-47.09 |
| US-48 | Search articles by content (premium and editorial) | 10 | TC-48.01 … TC-48.10 |
| US-50 | Separate metadata and content | 7 | TC-50.01 … TC-50.07 |
| US-51 | Clean HTML | 8 | TC-51.01 … TC-51.08 |
| US-52 | Cache by reading rights | 8 | TC-52.01 … TC-52.08 |
| US-53 | Protect HTML files with a private bucket + signed URLs | 9 | TC-53.01 … TC-53.09 |
| **Total** | **13 stories (Epic 5: 9, Epic 6: 4)** | **115 AC** | **TC-40.01 … TC-53.09 (115 suggested TCs)** |

In addition to the matrix above: the 27 rules DEC-01…DEC-27 trace back to stories in the "Related Stories" column of the DEC table; the 4 assumptions ASM-01…ASM-04 trace back to the affected ACs in the "Stories / ACs Relying on It" column of the ASM table.

## Checklist of Readiness Conditions for Test Case Generation (Definition of Ready for Test Cases)

A story in Part 3 is considered ready for test case generation only when **all** of the following items are satisfied:

- [ ] The story is kept true to the original: "As a / I want / so that" matches the original file, with no new scope added.
- [ ] Every number in the ACs has a source in the original file (preview formula `min(⌊total/3⌋, 300)`, 1 view/article/hour, top 4, update ≤ 10 minutes, update after publish ≤ 1 minute, signed URL 5 minutes, comparison of original publish date ≤ expiry date) — there are no invented numbers.
- [ ] Each AC contains only **one** single verifiable idea, written in Given/When/Then form.
- [ ] Each AC has specific data and boundaries: the exact character length of the sample article, the plan state of the sample actor, the original publish date relative to the expiry/cancellation date (before / equal to / after).
- [ ] Each AC has a measurable expected result: a countable number of characters, an HTTP code (200/403/404), a header value (`Cache-Control: private, no-store`), a JSON-LD field (`isAccessibleForFree`, `hasPart.cssSelector`), or a search marker result = 0 in the response.
- [ ] The sample actors cover all plan states: `anonymous`, `member_no_plan`, `member_pending`, `member_active`, `member_expired` (distinguishing articles originally published before/after expiry), `member_cancelled`, and the editorial roles when the story requires them.
- [ ] Boundary cases are present: articles of 0 characters and 1 character, the 300-character ceiling, graphemes/emoji at the cut point, original publish **exactly equal to** the expiry date, a signed URL at the exact moment of the 5-minute expiry, a view at the exact 1-hour boundary.
- [ ] Negative/security cases are present: the locked portion does not appear in HTML/RSC/props/JSON-LD, unauthorized API calls return 403, an unsigned bucket request returns 403, signed URLs do not appear on the client side.
- [ ] Every point that relies on an assumption is labelled **[ASSUMPTION]** together with the corresponding ASM code right at the AC (AC-41.06, AC-43.02, AC-47.08; all confirmed 2026-12-01 and now marked **[CONFIRMED …]**).
- [ ] Dependencies between stories are clearly stated at the beginning of the story (for example, US-48 depends on US-51 because the index is created from sanitized HTML; US-52 depends on US-37 because the cache must be cleared when an unlock window ends).
- [ ] Each AC already has a corresponding suggested TC in a 1-1 mapping and the story appears in full in the Traceability Matrix.
- [ ] There is no remaining vague wording such as "displays correctly / works well" without measurable criteria in the same AC.

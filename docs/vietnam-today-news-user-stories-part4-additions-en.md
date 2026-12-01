# Vietnam Today News — Detailed User Stories, Part 4: Additions (draft 2026-11-30)

> **Status: assumptions confirmed 2026-12-01** (ASM-05…ASM-13, as drafted; inline markers now read **[CONFIRMED 2026-12-01 — ASM-xx]**). Original note: These stories were added on 2026-11-30 at the product owner's request, for capabilities that the original `user-stories.md` (Parts 1–3) did not cover. They follow the same conventions as Parts 1–3: atomic ACs in Given / When / Then form, a 1-1 suggested TC per AC, every permission enforced on the server (refused call = **HTTP 403 + audit log**, anonymous = 401 unless stated), numbers marked **(default)** are configuration. Everything not yet decided is marked **[ASSUMPTION — ASM-xx]** and listed in the ASM table at the end; a story is not ready for test-case generation until its assumptions are confirmed.
>
> **Implementation (2026-11-30):** the P1 stories US-60, US-62, US-63 and US-64 are implemented using ASM-05, 06, 08, 10 and 11 as drafted; see `phase-6-p1-additions.md`. Those assumptions were confirmed on 2026-12-01. The P2 stories US-61 and US-65…US-68 are also implemented, using ASM-07, 09, 12 and 13 as drafted (confirmed on 2026-12-01); see `phase-7-p2-additions.md`.
>
> **Added 2026-12-02 (later):** US-74, an editor API with per-reporter tokens and an MCP server, so that an AI writing tool such as Claude Code can draft and submit articles for review. The product owner accepted the developer's proposal: tokens for reporters only, 90-day lifetime, an "AI-assisted" flag visible to editorial staff only, byline = the reporter who owns the token. Implemented the same day; see `us-74-editor-api.md`.
>
> **Added 2026-12-02:** US-72 (sign-up abuse protection) and US-73 (no subscribe prompts for readers who already read everything), both implemented the same day. US-72 also tightens AC-71.02 ("once per address" now means once per mailbox). The numbers in US-72 were proposed by the developer and accepted by the product owner on 2026-12-02; all are configuration.
>
> Shared actors and data are those of Parts 1–3 (section 11, "Shared Test Data Conventions"). New sample data is listed per story.

## Epic 7 — Operations & reader engagement

| Story | Name | Priority | Depends on |
|---|---|---|---|
| US-60 | Manage categories | P1 | US-42, US-14 |
| US-61 | Manage sub-topics | P2 | US-60, US-20, US-42 |
| US-62 | Plan expiry reminder email | P1 | US-05, US-16, mail provider (D-P3) |
| US-63 | Change my email address | P1 | US-01, US-03, US-04 |
| US-64 | Delete my own account | P1 | US-01, US-17, US-43 |
| US-65 | Comment on articles | P2 | US-41, US-47, US-51 |
| US-66 | Moderate comments | P2 | US-65, US-14 |
| US-67 | Daily news digest email | P2 | US-42, US-03, mail provider (D-P3) |
| US-68 | Public read-only article API | P2 | US-42, US-46, US-40 |
| US-69 | Live exchange rates on the site (Frankfurter) | P1 | US-42, job runner (D-A7) |
| US-70 | Exchange-rate comparison table | P2 | US-69 |
| US-71 | Sign-up bonus points, redeemable for premium | P1 | US-01, US-03, US-05, US-16 |
| US-72 | Sign-up abuse protection | P1 | US-03, US-71, mail provider (D-P3) |
| US-73 | No subscribe prompts for readers with full access | P2 | US-05, US-41, US-47 |
| US-74 | Editor API and MCP server for AI writing tools | P2 | US-20, US-21, US-23, US-30, US-11 |

### New permission rules (continuing PERM-01…PERM-23)

| ID | Action | Allowed | Prohibited / testable conditions |
|---|---|---|---|
| PERM-24 | Create / edit / reorder / hide a category or sub-topic | `system-admin`, `admin` | `reviewer`, `reporter`, `member`: 403 + audit; `anonymous`: 401 |
| PERM-25 | Change one's own email; delete one's own account | Any signed-in account for email change; **`member` only** for self-deletion [CONFIRMED 2026-12-01 — ASM-08] | Editorial accounts are deleted by an admin (US-10/US-11); calling self-deletion as an editorial role: 403 + audit |
| PERM-26 | Post a comment | `member` with a plan in effect, editorial roles [CONFIRMED 2026-12-01 — ASM-09] | `anonymous`: 401; `member` without a plan in effect: 403 + audit |
| PERM-27 | Hide / restore / delete any comment; close comments on an article | `system-admin`, `admin`, `reviewer` | `reporter` (even on their own article), `member`, `anonymous`: 403 + audit (401 for anonymous) |
| PERM-28 | Subscribe to / unsubscribe from the daily digest | Any signed-in account with a verified email; unsubscribe also via the signed link in the email | `anonymous` subscribe: 401 [CONFIRMED 2026-12-01 — ASM-12] |
| PERM-29 | Call the public read-only API | Everyone, including anonymous | Write methods (POST/PUT/PATCH/DELETE) on the public API: 405 |
| PERM-30 | Redeem one's own points for premium (US-71) | `member` with a verified email who has accepted the current terms | `anonymous`: 401; editorial roles: 403 + audit; there is no way to spend another account's points |
| PERM-31 | Issue / revoke an editor API token (US-74) | `system-admin`, `admin`; a token can only be issued **to** a `reporter` | Other roles: 403 + audit; issuing to any non-reporter account: 409 `not_reporter` |
| PERM-32 | Use the editor API with a token (US-74) | The token's own `reporter`, while the token is neither expired nor revoked and the account is active and still a reporter | No token / invalid / expired / revoked: 401. Other people's articles: 404. Publishing, approving, scheduling: impossible (a reporter never could; 403 + audit) |

---

### US-60 · Manage categories
**As an** admin, **I want** to create, rename, reorder and hide categories, **so that** the site sections follow the editorial plan without a code change.

**Priority:** P1 — the six sections are fixed in a migration today; any change needs a developer. | **Depends on:** US-42 (category pages), US-14 (audit)

**Preconditions:**
- The six current categories exist (economy, industry, technology, politics, markets, opinion).
- Category `technology` has published articles; a new category `society` has none.

**Reference test data:**
- Actors: `admin1`, `sysadmin1` (allowed); `reviewer1`, `reporter1`, `member_active`, `anonymous` (refused).
- New category: name `社会`, slug `society`. Rename sample: `テクノロジー` → `テクノロジー・IT`.

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-60.01 | An admin creates a category | Given `admin1` / When they create `社会` with slug `society` / Then it exists and gets a page | Slug: `a-z0-9-`, 2–40 characters, unique | DB: new category; `/category/society` returns 200 with an empty list; it appears in the navigation at the end of the order | Positive | TC-60.01 |
| AC-60.02 | Duplicate or malformed slugs are refused | Given `technology` exists / When an admin creates slug `technology`, then `Tech!` / Then both are refused | Duplicate; illegal characters | Validation error on the slug field; no row created | Negative | TC-60.02 |
| AC-60.03 | Renaming changes the label everywhere, not the URLs | Given `technology` has published articles / When renamed to `テクノロジー・IT` / Then navigation, lists and breadcrumbs show the new name | Article URLs contain the category **slug**, frozen at first publish (DEC-20) | New name displayed; every existing article URL still returns 200 | Positive | TC-60.03 |
| AC-60.04 | A category slug can change only while no article in it was ever published | Given `society` has no published article / When the admin changes its slug / Then it changes. Given `technology` has published articles / When the slug change is tried / Then it is refused | [CONFIRMED 2026-12-01 — ASM-05: changing a slug that appears in published URLs is not allowed] | `society` slug updated; `technology` slug change → validation error, slug unchanged | Boundary | TC-60.04 |
| AC-60.05 | Reordering changes the navigation order | Given 7 categories / When the admin moves `society` to position 2 / Then the header navigation and the editor's category list follow the new order | Order persisted in the DB | Navigation order matches the saved order on the next request | Positive | TC-60.05 |
| AC-60.06 | Hiding removes a category from navigation and from new-article choices, not its articles | Given `opinion` has published articles / When the admin hides it / Then it disappears from the navigation and the editor's category select; its articles stay readable | Hidden ≠ deleted | `/articles/{slug}` of its articles: 200; `/category/opinion`: 404 [CONFIRMED 2026-12-01 — ASM-06]; editor select: absent | Positive | TC-60.06 |
| AC-60.07 | A category with articles cannot be deleted; an empty one can | Given `technology` (with articles) and `society` (empty) / When the admin deletes each / Then `technology` is refused and `society` is deleted | Articles in any status (incl. drafts and trash) count | `technology`: 409 with an explanation; `society`: removed, `/category/society` 404 | Boundary | TC-60.07 |
| AC-60.08 | Only admins and system admins manage categories | Given reviewer, reporter, member, anonymous / When they call create / rename / reorder / hide / delete / Then all are refused | PERM-24 | 403 + audit (anonymous 401); categories unchanged | Permission | TC-60.08 |
| AC-60.09 | Every category change is audited | Given an admin creates, renames, reorders, hides and deletes / When the audit log is filtered by target type `category` / Then 5 records exist | Old and new values in the note | Each record has actor, time, action, target, result, old → new values | Audit | TC-60.09 |

### US-61 · Manage sub-topics
**As an** admin, **I want** each category to have a managed list of sub-topics, **so that** reporters pick consistent topics and the category filter (US-42) stays clean.

**Priority:** P2 — topics are free text today; typos create duplicate filter chips. | **Depends on:** US-60, US-20, US-42

**Preconditions:** Category `technology` exists with topics typed freely on existing articles (`半導体`, `生成AI`, `DX・IT`, `DX`).

**Reference test data:** Actors as US-60. Topic list for `technology`: `半導体`, `生成AI`, `DX・IT`.

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-61.01 | An admin defines the topic list of a category | Given `technology` / When the admin adds `半導体`, `生成AI`, `DX・IT` / Then the list is saved in that order | Name 1–30 characters, unique within the category | DB rows per topic, with order; audit records | Positive | TC-61.01 |
| AC-61.02 | Reporters pick a topic from the list of the selected category | Given the list above / When `reporter1` edits an article in `technology` / Then the sub-topic field offers exactly those 3 topics (or none) | Free text no longer accepted [CONFIRMED 2026-12-01 — ASM-07] | Saving a topic outside the list → validation error | Functional | TC-61.02 |
| AC-61.03 | Existing free-text topics are mapped once | Given articles with `DX` and `DX・IT` / When the admin merges `DX` into `DX・IT` / Then every article with `DX` now has `DX・IT` | Merge also applies to drafts and revisions | No article keeps `DX`; the category page shows one `DX・IT` chip | Positive | TC-61.03 |
| AC-61.04 | Renaming a topic updates its articles | Given `生成AI` is used by 3 articles / When renamed to `生成AI・LLM` / Then the 3 articles show the new name and the filter link uses it | — | Category filter `?topic=生成AI・LLM` returns the 3 articles | Positive | TC-61.04 |
| AC-61.05 | A topic in use cannot be deleted, only hidden | Given `半導体` is used / When the admin deletes it / Then it is refused; hiding it removes it from the editor choices only | — | Delete: 409; hide: articles keep the topic, filter chip remains while published articles use it | Boundary | TC-61.05 |
| AC-61.06 | Only admins and system admins manage topics | Given reviewer, reporter, member / When they call the topic APIs / Then all are refused | PERM-24 | 403 + audit; list unchanged | Permission | TC-61.06 |

### US-62 · Plan expiry reminder email
**As a** member, **I want** an email before my plan expires, **so that** I can renew in time even if I do not visit the site.

**Priority:** P1 — on-site reminders only reach members who visit (US-05). | **Depends on:** US-05 (7-day threshold), US-16 (plan data), mail provider (D-P3)

**Preconditions:** A working mail transport (the outbox in test environments). The expiry job runs at least daily.

**Reference test data:** `member_expiring` (7 days left), a member with 8 days left, `member_active` renewed after the reminder, `member_cancelled`, `member_expired`.

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-62.01 | One reminder email at 7 days left | Given a plan with exactly 7 days left / When the reminder job runs / Then the member receives one reminder email | Threshold **7 days (default)**, same as US-05 | Mailbox: 1 email with expiry date `YYYY年M月D日` and a link to the plan page | Boundary | TC-62.01 |
| AC-62.02 | No reminder at 8 days left | Given 8 days left / When the job runs / Then no email | Upper boundary | Mailbox: 0 reminder emails | Boundary | TC-62.02 |
| AC-62.03 | A reminder is sent only once per plan period | Given the reminder was sent / When the job runs again on the following days / Then no second reminder | Idempotency per (member, expiry date) | Mailbox: still 1 email; DB records the sent reminder | Reliability | TC-62.03 |
| AC-62.04 | A renewal resets the reminder | Given a reminder was sent and the admin renews (US-16) / When the new period reaches 7 days left / Then a new reminder is sent | New expiry date | 1 email for the new period | Functional | TC-62.04 |
| AC-62.05 | An expiry notice on the day after expiry | Given a plan expired yesterday / When the job runs / Then one "your plan has expired" email with a renewal link | [CONFIRMED 2026-12-01 — ASM-10: a second email after expiry is wanted] | Mailbox: 1 expiry email; never repeated | Functional | TC-62.05 |
| AC-62.06 | No reminders for cancelled plans or deleted / locked accounts | Given `member_cancelled`, a deleted member, a locked member with 7 days left / When the job runs / Then no email | — | Mailbox: 0 for all three | Negative | TC-62.06 |
| AC-62.07 | The email contains no article content and no personal data beyond the plan | Given a reminder email / When inspected / Then it has only the greeting, plan cycle, expiry date and links | — | No article text; no other member's data | Security | TC-62.07 |
| AC-62.08 | Sending failures are retried and audited | Given the mail transport fails once / When the job retries / Then the email is sent once and the failure is in the audit log | — | Audit: 1 failure record; mailbox: exactly 1 email | Reliability | TC-62.08 |

### US-63 · Change my email address
**As a** signed-in user, **I want** to change the email address of my account, **so that** I keep access when my address changes.

**Priority:** P1 — today only an admin can change an email (US-11), and members cannot. | **Depends on:** US-01, US-03 (verification), US-04 (password rules)

**Preconditions:** `member_active` signed in; new address `member_active_new@test.local` unused; `member_free@test.local` exists.

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-63.01 | The change requires the current password | Given the change form / When a wrong current password is entered / Then it is refused | — | Error on the password field; email unchanged; failed attempt audited | Security | TC-63.01 |
| AC-63.02 | The new address must be confirmed before it is used | Given a correct password and a new address / When submitted / Then a confirmation link goes to the **new** address and the account keeps the old one until confirmed | Link valid **24 hours (default, as US-03)** | Sign-in still with the old address; DB pending change recorded | Positive | TC-63.02 |
| AC-63.03 | Confirming switches the address and notifies the old one | Given the link is opened within 24 h / When confirmed / Then the account email becomes the new address and the old address receives a notice | Notice contains no link that could undo silently [CONFIRMED 2026-12-01 — ASM-11: the notice tells the owner to contact support if it was not them] | Sign-in with the new address works, with the old fails; old mailbox has the notice; audit `account.update` | Positive | TC-63.03 |
| AC-63.04 | An address already in use is refused without revealing the owner | Given `member_free@test.local` exists / When it is requested as the new address / Then the user sees the same "check your mailbox" message as for a free address | Same response as AC-63.02 | No confirmation email is sent to that address's owner as a confirmation; DB unchanged | Security | TC-63.04 |
| AC-63.05 | Expired or reused confirmation links do not work | Given a link older than 24 h, or one already used / When opened / Then it is refused | Single-use | Email unchanged on both attempts | Boundary | TC-63.05 |
| AC-63.06 | Other sessions end after the change | Given the user has another active session / When the change is confirmed / Then the other session is invalidated, the confirming one kept | As AC-04.09 | Other session: 401 / redirect to sign-in | Security | TC-63.06 |

### US-64 · Delete my own account
**As a** member, **I want** to delete my account myself, **so that** my personal data is no longer kept when I stop using the service.

**Priority:** P1 — personal-data requests otherwise need an admin by hand. | **Depends on:** US-01, US-17 (soft delete), US-43 (saved articles)

**Preconditions:** `member_free` and `member_active` signed in; `reporter1` signed in (editorial).

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-64.01 | Deletion requires the password and an explicit confirmation | Given the deletion page / When the member enters the correct password and confirms / Then the account is deleted | Confirmation = typing a fixed word or checking a box | Account soft-deleted as in US-17 (email freed); audit `account.delete` with actor = the member | Positive | TC-64.01 |
| AC-64.02 | Wrong password or missing confirmation deletes nothing | Given the deletion page / When the password is wrong or the confirmation missing / Then it is refused | — | Account still active | Negative | TC-64.02 |
| AC-64.03 | A member with a plan in effect is warned that no refund is made | Given `member_active` / When opening the deletion page / Then a warning states the remaining period is lost | [CONFIRMED 2026-12-01 — ASM-08: no automatic refund; refunds are handled manually] | Warning text present; deletion still possible | Functional | TC-64.03 |
| AC-64.04 | All sessions end and sign-in is no longer possible | Given the member has 2 sessions / When the account is deleted / Then both are invalidated | — | API with either old session: 401; sign-in with the old credentials: generic failure (AC-01.04) | Security | TC-64.04 |
| AC-64.05 | Personal data linked to the account is removed | Given saved articles, a pending plan request, digest subscription / When deleted / Then those records are removed or withdrawn | Audit records are kept (append-only, US-14) | Saved list rows: 0; pending request: withdrawn; digest: unsubscribed | Data | TC-64.05 |
| AC-64.06 | Editorial accounts cannot delete themselves | Given `reporter1` / When calling the self-deletion API / Then it is refused | PERM-25; editorial accounts go through US-10/US-11 | 403 + audit; account unchanged | Permission | TC-64.06 |

### US-65 · Comment on articles
**As a** member with a plan in effect, **I want** to comment on an article, **so that** I can share views with other readers and the editorial team.

**Priority:** P2 — engagement feature; the mock screens show a comment counter. | **Depends on:** US-41/US-47 (reading rights), US-51 (sanitization)

**Preconditions:** A published article A3000 with comments open; another article with comments closed (US-66).

**Reference test data:** `member_active`, `reviewer1` (allowed to post); `member_free`, `member_expired`, `anonymous` (refused). Comment text samples including `<script>`, a URL and 1,001 characters.

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-65.01 | Allowed readers post a comment | Given `member_active` on A3000 / When they post a comment / Then it appears under the article with their display name and time | 1–1,000 characters (default) | Comment visible on the next request; audit not required [CONFIRMED 2026-12-01 — ASM-09 on who may post] | Positive | TC-65.01 |
| AC-65.02 | Others cannot post | Given `member_free`, `member_expired` (article newer than expiry), `anonymous` / When they post / Then refused | PERM-26 | 403 + audit (anonymous 401); no comment stored | Permission | TC-65.02 |
| AC-65.03 | Comments are visible only to readers who can read the full article | Given A3000 has comments / When `anonymous` opens it / Then no comment text is in the response | Comments may quote locked content [CONFIRMED 2026-12-01 — ASM-09] | Anonymous response: comment count at most, no text; premium: full comments | Security | TC-65.03 |
| AC-65.04 | Comments are plain text | Given a comment with `<script>alert(1)</script>` and a link / When displayed / Then shown as text; URLs not clickable [ASSUMPTION] | — | No executable markup in the page; text escaped | Security | TC-65.04 |
| AC-65.05 | Length and rate limits | Given a 1,001-character comment, or a 6th comment within 10 minutes / When posted / Then refused | **1,000 characters; 5 comments / 10 minutes (default)** | Validation error / 429; nothing stored | Boundary | TC-65.05 |
| AC-65.06 | Authors may delete their own comment | Given `member_active`'s comment / When they delete it / Then it disappears | Another member's comment cannot be deleted by them (403) | Comment hidden for everyone; 403 for others | Functional | TC-65.06 |
| AC-65.07 | Readers can report a comment | Given a visible comment / When a reader reports it with a reason / Then it enters the moderation queue (US-66) | One report per reader per comment | Report stored; duplicate report ignored | Functional | TC-65.07 |
| AC-65.08 | Comments of unpublished or deleted articles are not shown anywhere | Given A3000 is unpublished / When anyone requests its comments / Then 404 | Same visibility as the article | 404; comment count not exposed | Negative | TC-65.08 |

### US-66 · Moderate comments
**As a** reviewer, **I want** to hide or delete inappropriate comments and close comments on an article, **so that** discussions stay lawful and on topic.

**Priority:** P2 — required as soon as US-65 is live. | **Depends on:** US-65, US-14

**Reference test data:** Reported comments C1, C2; article A3000. Actors: `reviewer1`, `admin1` (allowed); `reporter1`, `member_active` (refused).

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-66.01 | A moderation queue lists reported comments, oldest report first | Given C1 reported before C2 / When `reviewer1` opens the queue / Then C1, C2 in that order with reports and reasons | — | Queue order and contents as given | Functional | TC-66.01 |
| AC-66.02 | Hiding a comment requires a reason and is reversible | Given C1 / When hidden with a reason, then restored / Then it disappears and reappears | Empty reason refused | Hidden comment absent for readers; restore brings it back; both audited | State | TC-66.02 |
| AC-66.03 | Deleting a comment is permanent | Given C2 / When deleted / Then it is gone for everyone including moderators | Reason required | Comment row removed (or anonymised); audit record kept | State | TC-66.03 |
| AC-66.04 | Comments can be closed per article | Given A3000 / When a reviewer closes comments / Then nobody can post; existing comments stay visible | — | Post → 409 "comments closed"; reopen allows posting again | Functional | TC-66.04 |
| AC-66.05 | Only reviewers, admins and system admins moderate | Given `reporter1` (even the article owner) and `member_active` / When they call any moderation API / Then refused | PERM-27 | 403 + audit; nothing changed | Permission | TC-66.05 |
| AC-66.06 | Every moderation action is audited with its reason | Given hide, restore, delete, close, reopen / When the audit log is filtered / Then 5 records | — | Actor, time, action, target comment / article, reason | Audit | TC-66.06 |

### US-67 · Daily news digest email
**As a** member, **I want** a morning email with yesterday's headlines, **so that** I can follow the news without opening the site (the plan page promises "毎朝7時のベトナム経済ブリーフィング").

**Priority:** P2 — retention feature promised on the subscription page. | **Depends on:** US-42 (published lists), US-03 (verified email), mail provider (D-P3)

**Reference test data:** 5 articles published in the last 24 h, 1 unpublished, 1 in an unlock window; members subscribed / not subscribed / unverified.

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-67.01 | Members can subscribe and unsubscribe from their account page | Given a verified member / When they toggle the digest / Then the setting is saved | Unverified email: subscription refused with guidance | DB setting changes; unverified → validation error | Functional | TC-67.01 |
| AC-67.02 | The digest is sent once a day at 07:00 JST | Given subscribers / When the job runs at 07:00 JST / Then each subscriber receives exactly one digest | **07:00 JST (default)**; delay ≤ 10 minutes | 1 email per subscriber per day; rerun same day sends nothing | Time Boundary | TC-67.02 |
| AC-67.03 | Content: published articles of the last 24 h, metadata only | Given the sample data / When the digest is built / Then it lists the 5 published articles with title, sapo and link only | Unpublished article absent; no body text | Email: 5 items; locked-section marker 0 results | Security | TC-67.03 |
| AC-67.04 | One-click unsubscribe from the email | Given a digest email / When the unsubscribe link is opened and the single button on that page is pressed (or the mail client sends the `List-Unsubscribe-Post` one-click request) / Then the member is unsubscribed without signing in [CONFIRMED 2026-12-01: opening the link alone changes nothing, so mail scanners cannot unsubscribe] | Signed, single-purpose link; `List-Unsubscribe` header | Setting off; next day no email | Functional | TC-67.04 |
| AC-67.05 | No email when nothing was published | Given no article in the last 24 h / When the job runs / Then no digest is sent | — | Mailbox: 0 | Negative | TC-67.05 |
| AC-67.06 | Locked, deleted and unverified accounts receive nothing | Given such subscribers / When the job runs / Then no email | — | Mailbox: 0 for them | Negative | TC-67.06 |

### US-68 · Public read-only article API
**As a** partner developer, **I want** a read-only JSON API for published article metadata, **so that** apps and partner sites can list our headlines and link to the articles.

**Priority:** P2 — no consumer exists yet [CONFIRMED 2026-12-01 — ASM-13 on the actual consumer]. | **Depends on:** US-42 (lists), US-46 (title search), US-40 (no body for anonymous)

**Reference test data:** Published, draft, scheduled, unpublished articles; a restricted article with a locked-section marker; an article in an unlock window.

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-68.01 | List endpoint returns published articles, newest first, paginated | Given the sample data / When `GET /api/v1/articles?page=1` / Then only published articles, newest original publish first | Page size 20 (default), max 50 | JSON with items + total; non-published = 0 | Functional | TC-68.01 |
| AC-68.02 | Filters by category and title keyword | Given `?category=economy&q=金利` / When called / Then results match both | Same rules as US-42 / US-46 | Every item matches | Functional | TC-68.02 |
| AC-68.03 | Detail endpoint returns metadata only, never the body | Given a restricted article / When `GET /api/v1/articles/{slug}` / Then title, sapo, category, dates, cover, URL, `isAccessibleForFree` — no body | Marker after the preview cut | Marker 0 results; no body field | Security | TC-68.03 |
| AC-68.04 | Non-published articles are 404 | Given draft / scheduled / unpublished / deleted slugs / When requested / Then 404 | TRANS-19 | 404 for all | Negative | TC-68.04 |
| AC-68.05 | Read-only and rate limited | Given any client / When it sends POST/PUT/DELETE, or more than 60 requests / minute / Then 405 / 429 | **60 requests / minute / IP (default)** | 405 for writes; 429 with `Retry-After` | Security | TC-68.05 |
| AC-68.06 | Responses are cacheable by shared caches | Given a list or detail response / When the headers are inspected / Then `Cache-Control: public, max-age=60` | Metadata only, so shared caching is safe (contrast US-52) | Header present; unpublish reflected within 60 s | Technical | TC-68.06 |

### US-69 · Live exchange rates on the site (Frankfurter)
**As a** reader, **I want** the USD/VND and JPY/VND rates on the top page to be real, current figures with their date and source, **so that** I can rely on them instead of fixed sample numbers.

**Priority:** P1 — the top page shows hard-coded sample rates today (mock data). Added 2026-12-01 at the product owner's request; source chosen by the product owner: **Frankfurter** (`https://frankfurter.dev`, API v2). | **Depends on:** US-42 (top page), the in-process job runner (D-A7)

**Background (checked 2026-12-01):**
- Frankfurter v2 (`https://api.frankfurter.dev/v2/rates`) is free, needs no key, has no quota (abuse rate-limiting only) and no SLA. Commercial use is allowed; attribution is appreciated, not required.
- Its rates are **mid rates blended from central banks and other official sources**. VND is covered in v2 (not in v1, which carries ECB currencies only).
- They are reference figures, not the buying / selling rates of Vietnamese banks. This is acceptable (ASM-15, confirmed 2026-12-01).

**Scope:**
- USD/VND, JPY/VND, EUR/VND and EUR/JPY in:
  - the market ticker on every page;
  - EUR/VND and EUR/JPY were added on 2026-12-01 at the product owner's request. Pairs are written BASE/QUOTE in market convention, i.e. units of QUOTE per 1 BASE (EUR/JPY = yen per euro). The product owner confirmed this convention on 2026-12-01.
  - a 為替レート panel on the top page, the category pages and the article pages.
  - Before this story those places held a マーケット概況 / 関連マーケット指標 panel with sample data.
- Other indicators (VN-Index, HNX-Index, VN30, 日経平均, FPT) are not covered by Frankfurter. They are **hidden** until a real source is chosen (ASM-14, confirmed 2026-12-01).

**Reference test data:**
- A stubbed Frankfurter response with a series ending 2026-12-01:
  - USD/VND 25,866 → 25,881;
  - JPY/VND 162.12 → 162.06.
- Also stubbed: a timeout, an HTTP 500, a 422, and a malformed body.

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-69.01 | The rows show the latest stored rate | Given the stored rates above / When anyone opens the top page / Then USD/VND and JPY/VND show the latest value | USD/VND in whole đồng with thousands separators; JPY/VND = đồng per 1 yen, 2 decimals | `25,881` and `162.06` in the ticker and in the 為替レート panel | Functional | TC-69.01 |
| AC-69.02 | Day-over-day change with direction | Given the series above / When rendered / Then the change against the previous date in the series is shown as a signed percentage, coloured up / down | 2 decimals; 0.00 % is neutral | USD/VND `+0.06%` (up), JPY/VND `-0.04%` (down) | Functional | TC-69.02 |
| AC-69.03 | Source and date are visible | Given stored rates / When rendered / Then the rate date and the source are shown next to the rates | Wording: 「為替：Frankfurter（参考中値）12月1日」 | Text present on the top page | Functional | TC-69.03 |
| AC-69.04 | Rates come from a background job, never from a page request | Given the job runner / When pages are requested / Then no request to Frankfurter is made during rendering; the job fetches at most once per refresh interval | **60 min (default)**; 10 s timeout. One USD-based request (`base=USD&quotes=EUR,JPY,VND`); every pair on the site is derived from it, so all figures agree (changed 2026-12-01 with US-70) | 100 page loads → 0 Frankfurter calls; job: 1 call per interval | Technical | TC-69.04 |
| AC-69.05 | A failed fetch keeps the last good figures | Given stored rates / When Frankfurter times out, returns 5xx / 4xx or a body without valid positive rates / Then the stored rates and their date stay unchanged, and the failure is recorded | Failure audited as `system.job_failed`, at most once per refresh interval | Page still shows `25,881` with 12月1日; one audit entry per interval | Negative | TC-69.05 |
| AC-69.06 | No sample figures before the first successful fetch | Given an empty rate store / When rendered / Then the ticker strip and the 為替レート panel are omitted | — | No `USD/VND` / `JPY/VND` text on the page | Boundary | TC-69.06 |
| AC-69.07 | The reader's browser never contacts Frankfurter | Given any page / When it loads / Then only the server talks to Frankfurter, and the request carries no reader data | Server-side fetch only | No `frankfurter` host in page HTML / network log | Security | TC-69.07 |
| AC-69.08 | Same figures on every page | Given stored rates / When the top, a category and an article page are opened / Then all show the same values and date | — | Identical text | Functional | TC-69.08 |

### US-70 · Exchange-rate comparison table
**As a** reader doing business between Japan and Vietnam, **I want** one table that compares the yen, the dollar, the euro and the đồng against each other, **so that** I can read any cross rate (e.g. EUR→JPY, VND→USD) without calculating it myself.

**Priority:** P2. Added 2026-12-01 at the product owner's request.
- Form chosen by the product owner: a cross-rate table on its own page.
- Currencies chosen by the product owner: JPY, USD, EUR, VND.

**Depends on:** US-69 (rates job, source, refresh, failure handling).

**Rules:**
- Page `/markets/fx`, title 為替レート比較, public. It is linked from the 為替レート panel with 「一覧を見る」.
- Cell (row X, column Y) = how much Y one unit of X buys, i.e. `rate(USD→Y) / rate(USD→X)`.
- All cells come from the single USD-based rate set of AC-69.04, so the table and the ticker always agree.
- The ticker and the panel stay as in US-69 (USD/VND, JPY/VND).

**Reference test data:** USD-based rates for 2026-12-01:
- JPY 159.70, EUR 0.8612, VND 25,881;
- previous date: JPY 159.62, EUR 0.8620, VND 25,866.

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-70.01 | A 4 × 4 cross table | Given the reference rates / When anyone opens `/markets/fx` / Then rows and columns are JPY, USD, EUR, VND (in that order), each cell is the cross rate, the diagonal is "—" | JPY→VND = 25,881 / 159.70 | 12 values + 4 "—"; JPY row / VND column = `162.06` | Functional | TC-70.01 |
| AC-70.02 | Readable number format for every magnitude | Given the reference rates / When rendered / Then values ≥ 1,000 have no decimals, ≥ 100 two decimals, ≥ 1 four decimals, < 1 four significant digits | Boundary values 999.99 / 1,000 / 99.99 / 1 / 0.99 | `25,881`, `159.70`, `1.1612`, `0.006262`, `0.00003864` | Boundary | TC-70.02 |
| AC-70.03 | Each cell shows the day-over-day change | Given the previous rates / When rendered / Then each cell shows its signed % change, coloured up / down, neutral at 0.00 % | Same rule as AC-69.02 | e.g. USD→VND `+0.06%` | Functional | TC-70.03 |
| AC-70.04 | How to read the table, source and date | Given the page / When rendered / Then it explains the reading direction (「左の通貨1単位あたりの、上の通貨の金額」), names the source and date, and states that these are reference mid rates, not bank buying / selling rates | ASM-15 | Texts present | Functional | TC-70.04 |
| AC-70.05 | Agrees with the ticker | Given stored rates / When the top page and `/markets/fx` are opened / Then USD/VND and JPY/VND are the same figures in both | Derived from one rate set | Identical text | Functional | TC-70.05 |
| AC-70.06 | Reachable from the panel and listed in the sitemap | Given the top page / When 「一覧を見る」 on the 為替レート panel is clicked / Then `/markets/fx` opens; `sitemap.xml` lists it | — | Link target and sitemap entry | Functional | TC-70.06 |
| AC-70.07 | No data yet | Given an empty rate store / When `/markets/fx` is opened / Then HTTP 200 with 「為替レートを取得できていません。しばらくしてから再度ご確認ください。」 and no table, and no sample figures | — | No digits in the table area | Boundary | TC-70.07 |

### US-71 · Sign-up bonus points, redeemable for premium
**As a** new member, **I want** bonus points when I join that I can exchange for premium, **so that** I can try the paid content without paying.

**Priority:** P1. Added 2026-12-01 at the product owner's request, as a temporary campaign.

**Depends on:** US-01 / US-03 (registration, email verification), US-05 / US-16 (plans), US-64 (self-deletion).

**Decisions (product owner, 2026-12-01):**
- **Bonus:** **100 points (default)**, credited when a newly registered member **verifies their email**, not at registration. This stops throw-away addresses from earning points.
- **Who:** only accounts that register from now on. Existing members get nothing.
- **Redemption:** **90 points (default) = 1 month of premium**, activated immediately by the member. No admin step, no payment.
- **Ending the campaign:** set the bonus to 0 in configuration. Points already credited stay usable.

**Rules:**
- A redeemed month follows the same date rule as an admin renewal (AC-16.05/06):
  - a plan in effect is extended by 1 month from its current expiry date;
  - otherwise (no plan, expired, cancelled) the month starts today.
- Reading rights then follow the existing plan rules (US-41, US-47).
- Points are free (無償) points. They are never sold, have no cash value and cannot be transferred. The terms of use have a points section (第4条の2). The product owner decided on 2026-12-01 that no separate legal check of the points scheme is needed.

**Reference test data:**
- `member_new`: registered while the bonus is 100, not yet verified.
- `member_old`: registered before the feature.
- Accounts with 100, 180 and 89 points.
- Plan states: in effect until 2026-12-20, expired 2026-11-15, admin-cancelled, and none.
- Today = 2026-12-01 (JST).

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-71.01 | The bonus is credited on email verification | Given `member_new` / When they open the verification link / Then their balance becomes 100 and the history shows 「新規登録特典」 | **100 points (default)** | Balance 100; ledger +100; audit `points.signup_bonus` | Positive | TC-71.01 |
| AC-71.02 | Once per mailbox, ever | Given the bonus was credited for `a@example.jp` / When the same account verifies again, or the account is deleted and `a@example.jp` registers and verifies again, or an alias of the same mailbox verifies (`a+2@example.jp`; for Gmail also `a.b@gmail.com` vs `ab@gmail.com`, `googlemail.com`) / Then no second bonus | Compared as the canonical mailbox (lower case, `+tag` removed, Gmail dots removed); kept as a one-way hash after deletion (ASM-17). Hashes stored before 2026-12-02 still count (amended by US-72) | Second account balance 0; audit note `already claimed for this address` | Security | TC-71.02 |
| AC-71.03 | Accounts outside the campaign get no bonus | Given `member_old`, an account created by an admin (US-11), an account registered while the bonus is 0, or a campaign registration that verifies after the campaign ended / When they verify / Then balance stays 0 | Both registration and verification must fall within the campaign (ASM-18) | Balance 0; no ledger row; for the late verification, audit `points.signup_bonus` denied `campaign ended before email verification` | Negative | TC-71.03 |
| AC-71.04 | The campaign is announced on the registration page | Given the bonus is 100 / When `/register` is opened / Then it says 100 points are given after email confirmation and 90 points = 1 month of premium. With the bonus at 0, no notice | Texts use the configured numbers | Notice present / absent | Functional | TC-71.04 |
| AC-71.05 | Balance and history on My Page | Given a member with points / When `/account` is opened / Then the balance and the latest 20 movements (date, reason, ±points, balance) are shown | — | Rows match the ledger | Functional | TC-71.05 |
| AC-71.06 | Redeem 90 points for one month, immediately | Given 100 points and no plan / When the member confirms the exchange / Then premium is active from 2026-12-01 to 2027-01-01, balance 10 | Same end-date rule as an admin monthly activation | Plan active; ledger −90 with the period; audit `plan.redeem_points` | Positive | TC-71.06 |
| AC-71.07 | A plan in effect is extended, not restarted | Given a plan in effect until 2026-12-20 / When 90 points are redeemed / Then it runs until 2027-01-20, start date unchanged | Expired / cancelled plans restart today | Dates as stated | Boundary | TC-71.07 |
| AC-71.08 | The confirmation shows what happens; a stale confirmation is refused | Given the confirmation step showed "90 points, until 2027-01-01" / When the plan or balance changed before submitting / Then the exchange is refused and the new figures are shown | Same idea as the price check of the final confirmation screen | 409 `points_changed`; nothing deducted | Negative | TC-71.08 |
| AC-71.09 | Not enough points, or double submission, never overspends | Given 89 points → refused. Given 180 points and two simultaneous submissions of one confirmation / When both arrive / Then at most what the balance allows is redeemed and the balance never goes below 0 | Deduction is atomic | 89: 409 `insufficient_points`; balance ≥ 0 always | Security | TC-71.09 |
| AC-71.10 | Only the member themself, verified and on the current terms | Given anonymous / an editorial role / an unverified member / a member on old terms / When they try to redeem / Then 401 / 403 + audit / refused with guidance / `terms_outdated` | PERM-30 | No balance change | Security | TC-71.10 |
| AC-71.11 | A pending bank-transfer request is left alone | Given a pending plan request (US-06) / When points are redeemed / Then the request stays pending for the admin | — | Request status `pending` | Functional | TC-71.11 |
| AC-71.12 | Leaving forfeits the points | Given a member with points / When they open the deletion page / Then a warning states the points are lost; after deletion they cannot be restored | ASM-16 | Warning text; audit note records the forfeited balance | Functional | TC-71.12 |

### US-72 · Sign-up abuse protection
**As the** publisher, **I want** registration to resist bots and bonus farming, **so that** fake accounts cannot use up the daily mail quota, flood someone's inbox, or turn the sign-up bonus (US-71) into free premium.

**Priority:** P1. Added 2026-12-02 at the product owner's request.

**Depends on:** US-03 (registration, verification), US-71 (bonus), mail provider (D-P3, `MAIL_DAILY_LIMIT` 300 / 24 h).

**Why:** before this story, registration had no limit. Each attempt sends one mail; a duplicate address sends a notice to its owner; and `name+1@gmail.com`, `name+2@gmail.com`, … each earned 100 points, i.e. one more free month of premium.

**Rules (all numbers are configuration; defaults accepted 2026-12-02):**
- **Per client IP:** at most **5 registration attempts per hour (default, `REGISTER_IP_MAX_PER_HOUR`)**, whatever their outcome. Requests without a client IP (scripts) are not limited per IP. The client IP is the trusted one of phase 8 (`CLIENT_IP_HEADER`, `TRUSTED_PROXY_HOPS`).
- **Per mailbox:** at most **3 registration attempts per 24 hours (default, `REGISTER_EMAIL_MAX_PER_DAY`)** for the same canonical mailbox (see AC-71.02). Past the limit the page shows the usual "please check your mailbox" answer but **no mail is sent**, so the limit reveals nothing about whether the address exists (AC-03.05).
- **Verification resend:** at most **3 per member per 24 hours (default, `VERIFY_RESEND_MAX_PER_DAY`)**.
- **Bonus (US-71):** once per canonical mailbox; no bonus for throw-away mailbox domains (a built-in list: mailinator, yopmail, guerrillamail, …); at most **3 bonuses per client IP per 24 hours (default, `POINTS_BONUS_MAX_PER_IP_PER_DAY`)**, counted at verification. A refused bonus never blocks the verification itself.
- **Invisible bot checks on `/register`, no CAPTCHA:**
  - a honeypot field that people never see;
  - a signed "form shown at" stamp: a form sent back **within 3 seconds (default, `REGISTER_MIN_FILL_SECONDS`, 0 = off)** of being shown, a forged or missing stamp, or a stamp older than 24 hours is refused.
- Registration itself stays open to every address, including `+tag` addresses; aliases are only grouped for the limits and the bonus.
- Every refusal is written to the audit log (`account.register` / `points.signup_bonus`, result `denied`, with the reason and IP).
- `check:prod` warns when the limits look like development values (per IP > 20 / hour, bonus > 10 / IP / day, time check off). Development (`.env.local`) raises the per-IP limits because every local request comes from one IP.
- **Password-reset request (US-04)**, which also sends mail:
  - at most **5 requests per client IP per hour (default, `PASSWORD_RESET_IP_MAX_PER_HOUR`)**, a visible 429;
  - at most **3 per canonical mailbox per 24 hours (default, `PASSWORD_RESET_EMAIL_MAX_PER_DAY`)**, counted whether or not the address has an account;
  - past the mailbox limit the usual answer comes back but no mail is sent, so the answer still never tells whether an address is registered (AC-04.02).
- Not covered yet: Cloudflare Turnstile, planned for when the production domain exists.

**Reference test data:**
- Client IPs `203.0.113.9`, `203.0.113.10`.
- Mailboxes `victim@gmail.com`, `vic.tim@gmail.com`, `victim+1@gmail.com`, `victim+2@gmail.com`.
- `temp@mailinator.com`.
- A form stamp issued at T.

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-72.01 | Per-IP registration limit | Given 5 registration attempts from `203.0.113.9` within one hour / When a 6th arrives / Then it is refused; another IP is unaffected; the same IP may register again once the hour has passed | **5 / hour (default)**; boundary: 5th accepted, 6th refused | HTTP 429 「短時間に多くの登録手続きが行われました。…」; no user row; audit `account.register` denied `rate limited (ip)` | Security | TC-72.01 |
| AC-72.02 | Per-mailbox limit, silent | Given 3 attempts in 24 hours for `victim@gmail.com`, `vic.tim@gmail.com`, `victim+1@gmail.com` / When `victim+2@gmail.com` registers / Then the same success text is shown but no account and no mail are created | **3 / 24 h (default)**; aliases count together | Identical response text; 3 mails in total, none for the 4th; audit denied `rate limited (mailbox)` | Security | TC-72.02 |
| AC-72.03 | Verification resend limit | Given an unverified member who had the mail re-sent 3 times today / When they ask again / Then it is refused with guidance to use the mail already received | **3 / 24 h (default)** | 429 「確認メールの再送回数の上限に達しました。…」; no 4th resend | Negative | TC-72.03 |
| AC-72.04 | Bonus once per mailbox | Given `farmer@gmail.com` received the bonus / When `farmer+2@gmail.com` and `far.mer@gmail.com` register and verify / Then both are verified with no bonus | Canonical mailbox (AC-71.02) | Balances 0; audit `points.signup_bonus` denied `already claimed for this address` | Security | TC-72.04 |
| AC-72.05 | No bonus for throw-away mailboxes | Given `temp@mailinator.com` registers / When it verifies / Then the address is verified and no bonus is credited | Subdomains of listed domains included | Verified; balance 0; audit denied `disposable email domain` | Negative | TC-72.05 |
| AC-72.06 | Bonus limit per IP | Given 3 bonuses were credited to verifications from one IP in the last 24 hours / When a 4th account verifies from that IP / Then it is verified without a bonus; after 24 hours that IP may earn again | **3 / IP / 24 h (default)** | 4th balance 0; audit denied `too many bonuses from this IP today` | Security | TC-72.06 |
| AC-72.07 | Honeypot | Given the hidden field is filled / When the form is sent / Then the usual success text is shown but nothing is created and no mail is sent | Field invisible and out of the tab order; hidden from screen readers | No user row; audit denied `bot check: honeypot` | Security | TC-72.07 |
| AC-72.08 | Time trap | Given a form stamp issued at T / When the form is sent at T + 1 s, with a forged or missing stamp, or after 24 h / Then it is refused with a retry message; at T + 5 s it is accepted | **3 s (default)**; the stamp is HMAC-signed | 「送信が早すぎました。…」 or 「フォームの有効期限が切れました。…」; audit denied `bot check: too_fast` / `token` | Security | TC-72.08 |
| AC-72.09 | Normal sign-up unaffected | Given a person who fills the form in a few seconds from a fresh IP / When they register and verify / Then everything works as in US-03 / US-71, including with a `+tag` address | — | Account created, mail sent, bonus credited once | Positive | TC-72.09 |
| AC-72.10 | Password-reset limit per IP | Given 5 reset requests from one IP within an hour / When a 6th arrives (for any address) / Then it is refused and no mail is sent; another IP is unaffected | **5 / hour (default)** | 429 「短時間に多くのパスワード再設定の申請がありました。…」; audit `auth.rate_limited` denied `password reset request: rate limited (ip)` | Security | TC-72.10 |
| AC-72.11 | Password-reset limit per mailbox, silent | Given 3 reset requests in 24 hours for `member_active@test.local` and its aliases / When a 4th arrives / Then the usual answer is shown and no mail is sent; after 24 hours a request is mailed again | **3 / 24 h (default)**; aliases and addresses without an account count | Identical answer text; no 4th mail; audit denied `password reset request: rate limited (mailbox)` | Security | TC-72.11 |

### US-73 · No subscribe prompts for readers with full access
**As a** premium member (or an editor), **I want** the site to stop asking me to subscribe, **so that** the pages do not look as if my plan was missing.

**Priority:** P2. Added 2026-12-02 after a product-owner report ("the user is premium but 電子版を購読 is still shown").

**Depends on:** US-05 (plans), US-41 / US-47 (reading rights).

**Rules:**
- "Full access" = an editorial role, or a plan that is active and not past its expiry date (JST). This is the same rule as the paywall (US-41).
- With full access, these calls to action are hidden:
  - the header button 「電子版を購読」 / 「購読」 (desktop and mobile);
  - the 「ベトナム経済の深層を毎日お届け」 box on category pages.
- The article sidebar box was already hidden when the reader can read the article in full.
- Everyone else keeps them: anonymous readers, members without a plan, and pending, expired or cancelled plans. On an article that an expired or cancelled member cannot read, the button is 「プランを更新する」.

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-73.01 | Premium member sees no subscribe prompt | Given `member_active` (plan in effect) / When the top, a category, an article and `/markets/fx` are opened / Then there is no visible link to `/subscribe` | — | 0 visible `a[href="/subscribe"]` on the 4 pages | Functional | TC-73.01 |
| AC-73.02 | Editorial roles see none either | Given a reporter / When the same pages are opened / Then there is no visible link to `/subscribe` | — | 0 links | Functional | TC-73.02 |
| AC-73.03 | Readers without full access keep them | Given anonymous and `member_cancelled` / When the same pages are opened / Then the header button is shown, and the subscribe box is shown on a category page | Cancelled member on a locked article: 「プランを更新する」 | Links present | Functional | TC-73.03 |
| AC-73.04 | The day a plan expires | Given a plan expiring today (JST) / When the reader opens a page today, and again tomorrow / Then there is no prompt today, and the prompt is back tomorrow | Boundary: expiry date = today | As stated | Boundary | TC-73.04 |

### US-74 · Editor API and MCP server for AI writing tools
**As a** reporter, **I want** an AI writing tool (e.g. Claude Code) to create and submit drafts for me, **so that** I can turn press releases, interview notes and data into articles faster, while every article still passes editorial review.

**Priority:** P2. Added 2026-12-02 at the product owner's request.

**Depends on:** US-20 / US-21 (create, edit drafts), US-23 (submit for review), US-30 (review queue), US-11 (admin account screens).

**Decisions (product owner, 2026-12-02, the developer's proposal):**
- Only **reporters** hold tokens. An admin issues them on the reporter's account page.
- A token lives **90 days (default, `API_TOKEN_DAYS`)** and can be revoked at any time.
- Articles created or edited through the API carry an **"AI支援" flag**. Editorial screens show it (review queue, review page, editor); readers, the public API and search engines never see it.
- **Byline:** the reporter who owns the token, as for any article they write.

**Rules:**
- A token acts **as its reporter**, with exactly the reporter's rights (PERM-32). It cannot publish, approve or schedule; reviewers keep that step.
- The plain token (`vtn_…`) is shown **once**, at issue. The database stores only a SHA-256 of it and a short prefix for lists.
- A token stops working when it is revoked or expired, or when its account is locked, deleted or no longer a reporter.
- API under `/api/v1/editor`, `Authorization: Bearer vtn_…`, JSON:
  - `GET /categories` — categories and their sub-topics;
  - `GET /articles?status=&page=` — the reporter's own articles;
  - `POST /articles` — create a draft;
  - `GET /articles/{id}` — status, fields still missing for review, rejection reason, editor URL;
  - `PATCH /articles/{id}` — update a draft (only the fields sent);
  - `POST /articles/{id}/submit` — submit for review;
  - `POST /media` — upload an image (multipart `file`), returns its public URL.
- Input: only the documented fields (`title`, `slug`, `categoryId`, `topic`, `sapo`, `body`, `coverImageUrl`, `coverImageAlt`, `coverImageCaption`, `keywords`), each as a string (`keywords` also as an array). Anything else is a 400. The body HTML is sanitized exactly as in the editor. `slug` (the URL words) is required when the title has no ASCII words, as in the editor.
- At most **60 requests per token per minute (default, `EDITOR_API_RATE_PER_MINUTE`)**. Failed authentications are limited per client IP at the same rate.
- Every change is audited under the reporter's name, as in the editor; issuing and revoking tokens is audited under the admin (`api_token.issue`, `api_token.revoke`).
- An MCP server (`mcp/vtn-editor.mjs`, configured in `.mcp.json`) exposes the API as tools: `list_categories`, `list_my_articles`, `get_article`, `create_draft`, `update_draft`, `upload_image`, `submit_for_review`. It reads the token from the `VTN_API_TOKEN` environment variable, never from a file in the repository.

**Reference test data:** `reporter1`, `reporter2`, `admin1`, `reviewer1`, `member_active`; a token issued to `reporter1`.

| ID | Criterion | Given / When / Then | Specific data & boundary values | Verifiable expected result | Type | Suggested TC |
|---|---|---|---|---|---|---|
| AC-74.01 | An admin issues a token to a reporter, shown once | Given `admin1` on `reporter1`'s page / When they issue a token named "Claude Code" / Then the plain token is shown once and listed afterwards by name and prefix only | Lifetime **90 days (default)** | `vtn_` + 43 characters; only a hash stored; audit `api_token.issue` | Positive | TC-74.01 |
| AC-74.02 | Only admins issue, only to reporters | Given `reporter1` or `reviewer1` / When they try to issue a token → 403 + audit. Given `admin1` / When they try to issue to `member_active` or `reviewer1` → refused | PERM-31 | 403; 409 `not_reporter` | Security | TC-74.02 |
| AC-74.03 | Invalid tokens are refused | Given no token, a wrong one, a revoked one, an expired one (day 90), or the token of a locked account or of an account that became a reviewer / When any endpoint is called / Then 401 | Boundary: expiry instant | 401 with `WWW-Authenticate: Bearer`; no data | Security | TC-74.03 |
| AC-74.04 | Create a draft, flagged AI-assisted | Given a valid token / When `POST /articles` with a title and slug / Then a draft owned by `reporter1` exists, flagged AI-assisted, and the answer lists what is still missing for review | Missing: category, body, cover image | 201; `status: draft`, `aiAssisted: true`, `missingForReview` | Positive | TC-74.04 |
| AC-74.05 | Update a draft and upload images | Given the draft / When an image is uploaded and the draft is updated with category, topic, body and cover / Then nothing is missing and the URL is composed as usual | Slug `{category}-{words}-{id}` | `missingForReview: {}` | Positive | TC-74.05 |
| AC-74.06 | Submit for review; no publishing through the API | Given a complete draft / When it is submitted / Then it is `in_review` and further edits are refused until it is back in draft; any attempt to approve or publish as the token's reporter is 403 + audit | Same transitions as US-23 | `in_review`; 409 `withdraw_first`; 403 | Security | TC-74.06 |
| AC-74.07 | Other people's articles do not exist | Given `reporter2`'s token / When it reads, updates or submits `reporter1`'s article / Then 404 | AC-20.11 | 404 on all three | Security | TC-74.07 |
| AC-74.08 | Reviewers see the flag, readers never do | Given a submitted AI-assisted article / When `reviewer1` opens the queue and the review page / Then 「AI支援」 is shown; the public article page, the public API and the sitemap never mention it | — | Badge present on editorial screens; no `aiAssisted` in public output | Functional | TC-74.08 |
| AC-74.09 | Only documented fields | Given a body with `status: "published"` or a non-string title / When it is sent / Then 400 and nothing changes | — | 400 `invalid_fields` | Negative | TC-74.09 |
| AC-74.10 | Rate limit | Given 60 requests in one minute with one token / When the 61st arrives / Then 429 with `Retry-After` | **60 / minute (default)** | 429 | Boundary | TC-74.10 |
| AC-74.11 | Revoke | Given an active token / When an admin revokes it / Then the next call is 401 and the list shows it as 無効化済み | — | 401; audit `api_token.revoke` | Functional | TC-74.11 |
| AC-74.12 | Works from Claude Code through MCP | Given `.mcp.json` and `VTN_API_TOKEN` set / When the tools are called in order (categories → create → upload → update → submit) / Then the article is in the review queue with the AI flag | — | As stated | Functional | TC-74.12 |

---

## Assumptions requiring confirmation (ASM-05…ASM-18)

All confirmed by the product owner on 2026-12-01: ASM-14 as "hide the stock indicators", ASM-18 as the alternative (no bonus once the campaign has ended), the others as drafted.

| ID | Assumption | Stories / ACs | Impact if changed |
|---|---|---|---|
| ASM-05 | **[CONFIRMED 2026-12-01 — yes]** A category slug can change only while none of its articles was ever published (published URLs contain it). | AC-60.04 | If renames must be allowed: a redirect table for `/category/{old}` is needed; article URLs still never change (DEC-20). |
| ASM-06 | **[CONFIRMED 2026-12-01 — yes]** A hidden category's page returns 404; its articles stay readable. | AC-60.06 | Alternative: the page stays reachable but is not linked. |
| ASM-07 | **[CONFIRMED 2026-12-01 — yes]** Sub-topics become a managed list; free-text topics are no longer accepted. | AC-61.02 | If free text stays: US-61 shrinks to merge / rename tools only. |
| ASM-08 | **[CONFIRMED 2026-12-01 — yes]** Only members can delete themselves; a remaining paid period is not refunded automatically. | PERM-25, AC-64.03, AC-64.06 | Refund rules would need an admin workflow (manual payments, DEC-13). |
| ASM-09 | **[CONFIRMED 2026-12-01 — yes]** Only members with a plan in effect and editorial roles may post comments, and comments are visible only to readers with full rights to the article. | PERM-26, AC-65.01–65.03 | Opening comments to all members / anonymous readers requires moderation before publication. |
| ASM-10 | **[CONFIRMED 2026-12-01 — yes]** Besides the 7-day reminder, one "plan expired" email is sent the day after expiry. | AC-62.05 | Drop AC-62.05 if only one email is wanted. |
| ASM-11 | **[CONFIRMED 2026-12-01 — yes]** When an email is changed, the old address gets a notice with a support contact, not an undo link. | AC-63.03 | An undo link would need its own token flow. |
| ASM-12 | **[CONFIRMED 2026-12-01 — yes]** The digest is for signed-in members only (not anonymous newsletter sign-ups). | PERM-28, US-67 | Anonymous sign-ups need double opt-in and a separate subscriber list. |
| ASM-13 | **[CONFIRMED 2026-12-01 — yes]** The public API serves metadata only and has no named consumer yet. | US-68 | If a mobile app is planned, an authenticated API with reading rights (US-41/47) is needed instead. |
| ASM-14 | **[CONFIRMED 2026-12-01 — hide]** The stock indicators (VN-Index, HNX-Index, VN30, 日経平均, FPT) are hidden until a real data source is chosen. The ticker and the panels show only the two rates. | US-69 scope | Showing them again needs a data source and an adapter like US-69. Sample figures are never shown. |
| ASM-16 | **[CONFIRMED 2026-12-01 — yes]** Points never expire, have no cash value, cannot be transferred, and are forfeited when the account is deleted. | AC-71.12, terms of use | An expiry date would need a job and a reminder; a refund of points is not possible because nothing was paid. |
| ASM-17 | **[CONFIRMED 2026-12-01 — yes]** To keep "once per address", a one-way hash of an address that received the bonus is kept after the account is deleted. The privacy policy mentions it. | AC-71.02, privacy policy | Without it, delete-and-re-register earns a new bonus each time. |
| ASM-18 | **[CONFIRMED 2026-12-01 — the alternative]** Once the campaign has ended (bonus set to 0), a verification earns nothing, even for an account that registered during the campaign. The registration notice and the terms say the email must be confirmed during the campaign period. | AC-71.03 | — |
| ASM-15 | **[CONFIRMED 2026-12-01 — yes]** A blended central-bank **mid rate** is acceptable as a reference figure, labelled 参考中値. | AC-69.03 | If readers need the rates of Vietnamese banks (e.g. Vietcombank buying / selling), Frankfurter is not the right source. |

## Traceability (Part 4)

| Story | Name | Number of ACs | TC ID Range |
|---|---|---|---|
| US-60 | Manage categories | 9 | TC-60.01 … TC-60.09 |
| US-61 | Manage sub-topics | 6 | TC-61.01 … TC-61.06 |
| US-62 | Plan expiry reminder email | 8 | TC-62.01 … TC-62.08 |
| US-63 | Change my email address | 6 | TC-63.01 … TC-63.06 |
| US-64 | Delete my own account | 6 | TC-64.01 … TC-64.06 |
| US-65 | Comment on articles | 8 | TC-65.01 … TC-65.08 |
| US-66 | Moderate comments | 6 | TC-66.01 … TC-66.06 |
| US-67 | Daily news digest email | 6 | TC-67.01 … TC-67.06 |
| US-68 | Public read-only article API | 6 | TC-68.01 … TC-68.06 |
| US-69 | Live exchange rates on the site (Frankfurter) | 8 | TC-69.01 … TC-69.08 |
| US-70 | Exchange-rate comparison table | 7 | TC-70.01 … TC-70.07 |
| US-71 | Sign-up bonus points, redeemable for premium | 12 | TC-71.01 … TC-71.12 |
| US-72 | Sign-up abuse protection | 11 | TC-72.01 … TC-72.11 |
| US-73 | No subscribe prompts for readers with full access | 4 | TC-73.01 … TC-73.04 |
| US-74 | Editor API and MCP server for AI writing tools | 12 | TC-74.01 … TC-74.12 |
| **Total** | **15 stories (Epic 7)** | **115 AC** | **TC-60.01 … TC-74.12** |

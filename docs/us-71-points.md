# US-71 — Sign-up bonus points, redeemable for premium: status

Added and implemented on 2026-12-01 at the product owner's request, as a temporary campaign. The story is in `vietnam-today-news-user-stories-part4-additions-en.md` (US-71, AC-71.01…12, PERM-30, ASM-16…18).

## Decisions (product owner, 2026-12-01)

- 100 points (default) are credited when a **newly registered** member **verifies their email**. Crediting at registration was rejected because throw-away addresses would earn points.
- Existing members get nothing.
- 90 points (default) = 1 month of premium, activated immediately by the member. There is no admin step and no payment.
- The campaign ends by setting `POINTS_SIGNUP_BONUS=0`. Points already credited stay usable.
- Later decisions:
  - ASM-16 and ASM-17 are confirmed.
  - ASM-18: once the campaign has ended, a verification earns nothing, even for an account that registered during it.
  - No separate legal check of the points scheme is needed, so the ［要確認］ was removed.

## What exists

| Item | Where | Notes |
|---|---|---|
| Data | migration 0019 | `users.points_balance` (never below 0); `users.signup_bonus_points` (the bonus promised at registration); `points_ledger` (append-only history); `signup_bonus_claims` (SHA-256 of each address that received the bonus). |
| Service | `src/server/points/points.ts` | `creditSignupBonus` (gives nothing once the campaign is off), run inside the email-verification transaction and also on a first confirmation through an email change. `getPointsView`, `getRedemptionQuote`, `redeemPointsForPremium`. |
| Registration | `src/server/auth/registration.ts` | Stores the promised bonus; `verifyEmail` returns `bonusPoints`. The verification screen says 「…100ポイントを付与しました…」. |
| My Page | `/account#points` | Balance, the latest 20 movements, and a two-step 「90ポイントで有料会員1か月分と交換する」 → confirmation. The confirmation shows the points used, the balance after, the period and that nothing is charged. Without enough points it says how many are missing. |
| Other screens | `/register`, `/subscribe`, `/account/delete` | Campaign notice on `/register` (numbers from config). A "you can use your points" link on `/subscribe`. A forfeiture warning on the delete page; the self-delete audit note records the forfeited points. |
| Legal drafts | `src/content/legal/documents.ts` | 利用規約 第4条の2（ポイント）: the bonus requires both registration and email confirmation during the campaign period. 個人情報保護方針: points history, and the hashed address kept after deletion. `TERMS_VERSION` was **not** changed, because the terms are still an unpublished draft. Change it at launch. |
| Config | `POINTS_SIGNUP_BONUS` (100, 0 = off), `POINTS_PER_PREMIUM_MONTH` (90) | |
| Audit | `points.signup_bonus` (success, or denied with `already claimed for this address`), `plan.redeem_points` | |

## Behaviours

- **Period:** the same rule as an admin renewal.
  - A plan in effect is extended from its expiry date; its start date is kept.
  - No plan, an expired plan or a cancelled plan starts today and runs `addCycle(today, monthly)`, e.g. 2026-12-01 → 2027-01-01.
  - The plan's cycle label is kept (`monthly` when there was none).
- **Safety:**
  - The confirmation carries the period and the cost it showed. If either changed, the exchange is refused (`points_changed`).
  - The deduction is one conditional `UPDATE … WHERE points_balance >= cost`, so a double submission can never take the balance below 0 (`insufficient_points`).
- **Who:** members only, with a verified email and on the current terms.
  - Anonymous: 401.
  - Editorial roles: 403 + audit.
  - Unverified member: `email_not_verified`.
  - Member on old terms: `terms_outdated`.
- **Pending bank transfer:** a pending request stays pending for the admin.
- **Once per address:**
  - A second verification of the same account credits nothing (ledger check).
  - Delete and re-register with the same address credits nothing (hash claim, case-insensitive).
  - Known gap: a member who changes to a new address, deletes the account, then registers with that new address gets a second bonus. Closing it would mean also recording the new address when it is confirmed.

## Tests

- **Unit** (`src/server/points/points.test.ts`, 12 tests):
  - bonus only on verification;
  - once per account and once per address (including delete and re-register in upper case);
  - nothing for existing members or with the bonus at 0;
  - nothing after the campaign ends, audited as `campaign ended before email verification` (ASM-18);
  - redeeming from no plan / in effect / expired / cancelled;
  - stale confirmation, too few points, double submission;
  - every role and state check;
  - pending request untouched;
  - forfeiture in the audit note.
- **Browser** (`npm run e2e -- points`, 3 scenarios): the register-page notice, the bonus after verification, the two-step exchange on My Page (balance 100 → 10, plan active, history), and the delete-page warning.
  - Each run leaves one `e2e-points-*@example.test` member in the dev database.
- **Totals:** 741 unit tests and all 10 e2e suites pass; typecheck, lint and build are clean. `check:prod` still lists 20 legal items; the points clause adds none.

## Open

- **Not requested:**
  - an admin screen to view or adjust a member's points;
  - closing the gap described under "Once per address".

import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { deleteOwnAccount, confirmEmailChange, requestEmailChange } from "@/server/accounts/self-service";
import { register, verifyEmail } from "@/server/auth/registration";
import { auditLog, planRequests, pointsLedger, subscriptions, users } from "@/server/db/schema";
import { getPlanView, submitPlanRequest } from "@/server/plans/plans";
import { getPointsView, getRedemptionQuote, redeemPointsForPremium } from "@/server/points/points";
import { createHarness, type Harness } from "@/server/testing/test-context";

/** US-71: sign-up bonus points, redeemable for premium. Today = 2026-11-30 (JST) in the harness. */

let h: Harness;
beforeEach(async () => {
  h = await createHarness();
});
afterEach(() => h.close());

const NEW = "points-new@test.local";
const PASSWORD = "Points#New-Test-1";

async function registerAndVerify(email = NEW) {
  await register(h.ctx(), h.anonymous, { email, password: PASSWORD, acceptTerms: true });
  return verifyEmail(h.ctx(), h.lastLinkToken(email.toLowerCase())!);
}
const setBalance = (email: string, points: number) => h.db.update(users).set({ pointsBalance: points }).where(eq(users.id, h.userRow(email).id)).run();
const balance = (email: string) => h.userRow(email).pointsBalance;
const audits = (action: string) => h.db.select().from(auditLog).where(eq(auditLog.action, action)).all();
const redeem = (email: string, confirmed?: { expiresOn: string; cost: number }) => {
  const q = getRedemptionQuote(h.ctx(), h.userRow(email).id);
  return redeemPointsForPremium(h.ctx(), h.as(email), confirmed ?? { expiresOn: q.expiresOn, cost: q.cost });
};

describe("sign-up bonus", () => {
  it("AC-71.01 100 points on email verification, not at registration", async () => {
    await register(h.ctx(), h.anonymous, { email: NEW, password: PASSWORD, acceptTerms: true });
    expect(balance(NEW)).toBe(0);
    expect(h.userRow(NEW).signupBonusPoints).toBe(100);

    const result = verifyEmail(h.ctx(), h.lastLinkToken(NEW)!);
    expect(result.bonusPoints).toBe(100);
    expect(balance(NEW)).toBe(100);
    expect(getPointsView(h.ctx(), h.userRow(NEW).id).history).toEqual([
      { at: h.now, reason: "signup_bonus", delta: 100, balanceAfter: 100, note: null },
    ]);
    expect(audits("points.signup_bonus")).toEqual([expect.objectContaining({ result: "success", note: "+100 points" })]);
  });

  it("AC-71.02 once per account: a second verification credits nothing", async () => {
    await registerAndVerify();
    // Email change to a new address re-verifies the account.
    await requestEmailChange(h.ctx(), h.as(NEW), { currentPassword: PASSWORD, newEmail: "points-new2@test.local" });
    confirmEmailChange(h.ctx(), h.as(NEW), h.lastLinkToken("points-new2@test.local")!);
    expect(balance("points-new2@test.local")).toBe(100);
    expect(h.db.select().from(pointsLedger).all()).toHaveLength(1);
  });

  it("AC-71.02 once per address ever: delete and re-register with the same address gets nothing", async () => {
    await registerAndVerify();
    await deleteOwnAccount(h.ctx(), h.as(NEW), { password: PASSWORD, confirmed: true });

    const again = await registerAndVerify(NEW.toUpperCase());
    expect(again.bonusPoints).toBe(0);
    expect(balance(NEW)).toBe(0);
    expect(audits("points.signup_bonus").map((a) => [a.result, a.note])).toEqual([
      ["success", "+100 points"],
      ["denied", "already claimed for this address"],
    ]);
  });

  it("AC-71.03 existing members, admin-created accounts and registrations while the bonus is 0 get nothing", async () => {
    expect(balance("member_free@test.local")).toBe(0);
    expect(h.userRow("member_free@test.local").signupBonusPoints).toBeNull();

    const off = await createHarness({ config: { POINTS_SIGNUP_BONUS: "0" } });
    try {
      await register(off.ctx(), off.anonymous, { email: NEW, password: PASSWORD, acceptTerms: true });
      expect(verifyEmail(off.ctx(), off.lastLinkToken(NEW)!).bonusPoints).toBe(0);
      expect(off.userRow(NEW).pointsBalance).toBe(0);
    } finally {
      off.close();
    }
  });

  it("ASM-18 (confirmed) once the campaign has ended, a later verification earns nothing", async () => {
    await register(h.ctx(), h.anonymous, { email: NEW, password: PASSWORD, acceptTerms: true });
    const token = h.lastLinkToken(NEW)!;
    const ended = { ...h.config, points: { ...h.config.points, signupBonus: 0 } };
    expect(verifyEmail(h.ctx({ config: ended }), token).bonusPoints).toBe(0);
    expect(balance(NEW)).toBe(0);
    expect(audits("points.signup_bonus")).toEqual([expect.objectContaining({ result: "denied", note: "campaign ended before email verification" })]);
  });
});

describe("redeeming points for premium", () => {
  it("AC-71.06 90 points → one month from today, immediately; 10 points left", async () => {
    await registerAndVerify();
    const result = redeem(NEW);
    expect(result).toMatchObject({ cost: 90, balanceAfter: 10, startedOn: "2026-11-30", expiresOn: "2026-12-30", extends: false });
    expect(getPlanView(h.ctx(), h.userRow(NEW).id)).toMatchObject({ status: "active", expiresOn: "2026-12-30" });
    expect(balance(NEW)).toBe(10);
    expect(getPointsView(h.ctx(), h.userRow(NEW).id).history[0]).toMatchObject({ reason: "redeem_premium", delta: -90, balanceAfter: 10, note: "2026-11-30→2026-12-30" });
    expect(audits("plan.redeem_points")).toEqual([expect.objectContaining({ result: "success", note: "-90 points; monthly 2026-11-30→2026-12-30" })]);
  });

  it("AC-71.07 a plan in effect is extended from its expiry; expired and cancelled plans restart today", async () => {
    for (const email of ["member_expiring@test.local", "member_expired@test.local", "member_cancelled@test.local"]) setBalance(email, 90);
    const before = h.db.select().from(subscriptions).where(eq(subscriptions.userId, h.userRow("member_expiring@test.local").id)).get()!;

    expect(redeem("member_expiring@test.local")).toMatchObject({ startedOn: before.startedOn, expiresOn: "2027-01-07", extends: true });
    expect(redeem("member_expired@test.local")).toMatchObject({ startedOn: "2026-11-30", expiresOn: "2026-12-30", extends: false });
    expect(redeem("member_cancelled@test.local")).toMatchObject({ startedOn: "2026-11-30", expiresOn: "2026-12-30" });
    expect(getPlanView(h.ctx(), h.userRow("member_cancelled@test.local").id).status).toBe("active");
  });

  it("AC-71.08 a confirmation that no longer matches is refused and nothing is spent", async () => {
    setBalance("member_expiring@test.local", 180);
    const shown = getRedemptionQuote(h.ctx(), h.userRow("member_expiring@test.local").id);
    redeem("member_expiring@test.local"); // e.g. another tab redeemed first: the period moved on
    expect(() => redeemPointsForPremium(h.ctx(), h.as("member_expiring@test.local"), shown)).toThrow(expect.objectContaining({ reason: "points_changed" }));
    expect(() => redeemPointsForPremium(h.ctx(), h.as("member_expiring@test.local"), { expiresOn: "2027-02-07", cost: 1 })).toThrow(
      expect.objectContaining({ reason: "points_changed" })
    );
    expect(balance("member_expiring@test.local")).toBe(90);
  });

  it("AC-71.09 not enough points is refused; the balance never goes below 0", async () => {
    setBalance("member_free@test.local", 89);
    expect(() => redeem("member_free@test.local")).toThrow(expect.objectContaining({ reason: "insufficient_points" }));
    expect(balance("member_free@test.local")).toBe(89);
    expect(getPlanView(h.ctx(), h.userRow("member_free@test.local").id).status).toBe("none");

    setBalance("member_free@test.local", 90);
    const shown = getRedemptionQuote(h.ctx(), h.userRow("member_free@test.local").id);
    redeemPointsForPremium(h.ctx(), h.as("member_free@test.local"), shown);
    // The same confirmation submitted twice: the second finds the period changed or the points gone.
    expect(() => redeemPointsForPremium(h.ctx(), h.as("member_free@test.local"), shown)).toThrow();
    expect(balance("member_free@test.local")).toBe(0);
  });

  it("AC-71.10 anonymous 401, editorial 403 + audit, unverified and outdated terms refused", async () => {
    const any = { expiresOn: "2026-12-30", cost: 90 };
    expect(() => redeemPointsForPremium(h.ctx(), h.anonymous, any)).toThrow(expect.objectContaining({ code: "unauthenticated" }));
    expect(() => redeemPointsForPremium(h.ctx(), h.as("reporter1@test.local"), any)).toThrow(expect.objectContaining({ code: "forbidden" }));
    const denied = h.db.select().from(auditLog).where(and(eq(auditLog.action, "auth.permission_denied"), eq(auditLog.note, "plan.redeem_points"))).all();
    expect(denied.map((row) => row.actorLabel)).toEqual(expect.arrayContaining(["reporter1@test.local"]));

    await register(h.ctx(), h.anonymous, { email: NEW, password: PASSWORD, acceptTerms: true });
    setBalance(NEW, 100);
    expect(() => redeem(NEW)).toThrow(expect.objectContaining({ reason: "email_not_verified" }));

    setBalance("member_free@test.local", 100);
    h.db.update(users).set({ termsVersion: "old" }).where(eq(users.id, h.userRow("member_free@test.local").id)).run();
    expect(() => redeem("member_free@test.local")).toThrow(expect.objectContaining({ reason: "terms_outdated" }));
    expect(balance("member_free@test.local")).toBe(100);
  });

  it("AC-71.11 a pending bank-transfer request stays pending", async () => {
    await registerAndVerify();
    submitPlanRequest(h.ctx(), h.as(NEW), "monthly", { shownPriceYen: 3800 });
    redeem(NEW);
    const request = h.db.select().from(planRequests).where(eq(planRequests.userId, h.userRow(NEW).id)).get();
    expect(request?.status).toBe("pending");
  });

  it("AC-71.12 deleting the account forfeits the points, recorded in the audit note", async () => {
    await registerAndVerify();
    await deleteOwnAccount(h.ctx(), h.as(NEW), { password: PASSWORD, confirmed: true });
    expect(audits("account.self_delete")[0].note).toBe("100 points forfeited");
  });
});

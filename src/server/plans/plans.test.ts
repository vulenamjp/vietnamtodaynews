import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { plans } from "@/lib/news-data";
import { planPrice } from "@/lib/plan-pricing";
import { listAuditLog } from "@/server/audit/audit-log";
import { planRequests, subscriptions } from "@/server/db/schema";
import { addCycle, addMonths, jstToday } from "@/server/plans/dates";
import {
  activatePlan,
  cancelPlan,
  expirePlans,
  getMyPlan,
  getPlanView,
  listPlans,
  renewPlan,
  submitPlanRequest,
  withdrawPlanRequest,
} from "@/server/plans/plans";
import { createHarness, DAY, type Harness } from "@/server/testing/test-context";

let h: Harness;
beforeEach(async () => {
  h = await createHarness(); // now = 2026-11-30 12:00 JST
});
afterEach(() => h.close());

const ADMIN = "admin1@test.local";
const id = (email: string) => h.userRow(email).id;
const view = (email: string) => getPlanView(h.ctx(), id(email));
const pendingRequestId = (email: string) =>
  h.db.select().from(planRequests).where(and(eq(planRequests.userId, id(email)), eq(planRequests.status, "pending"))).get()!.id;
const deniedCount = () => listAuditLog(h.db, { result: "denied" }).total;

describe("plan dates", () => {
  it("AC-16.02/03 +1 month and +1 year", () => {
    expect(addCycle("2026-11-30", "monthly")).toBe("2026-12-30");
    expect(addCycle("2026-11-30", "yearly")).toBe("2027-11-30");
  });

  it("AC-16.04 month-end start clamps to the last day of the target month", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonths("2026-12-31", 1)).toBe("2027-01-31");
    expect(addMonths("2028-02-29", 12)).toBe("2029-02-28");
  });

  it("JST calendar date", () => {
    expect(jstToday(new Date("2026-11-30T14:59:59Z"))).toBe("2026-11-30");
    expect(jstToday(new Date("2026-11-30T15:00:00Z"))).toBe("2026-12-01");
  });
});

describe("US-05 my plan status", () => {
  it("AC-05.01 active: cycle, start, expiry, status", () => {
    expect(getMyPlan(h.ctx(), h.as("member_active@test.local"))).toMatchObject({
      status: "active",
      cycle: "monthly",
      startedOn: "2026-11-25",
      expiresOn: "2026-12-25",
      renewalReminder: false,
    });
  });

  it("AC-05.03/04/05/06 none, pending, expired and cancelled states", () => {
    expect(view("member_free@test.local")).toMatchObject({ status: "none", startedOn: null, expiresOn: null });
    expect(view("member_pending@test.local")).toMatchObject({ status: "pending", expiresOn: null, pendingRequest: { cycle: "monthly" } });
    expect(view("member_expired@test.local")).toMatchObject({ status: "expired", expiresOn: "2026-10-31" });
    expect(view("member_cancelled@test.local")).toMatchObject({ status: "cancelled", cancelledOn: "2026-11-10" });
  });

  it("AC-05.07/08 reminder at exactly 7 days left, not at 8", () => {
    expect(view("member_expiring@test.local")).toMatchObject({ daysRemaining: 7, renewalReminder: true });
    h.advance(-DAY);
    expect(view("member_expiring@test.local")).toMatchObject({ daysRemaining: 8, renewalReminder: false });
  });

  it("AC-05.09 anonymous cannot read a plan; a member only ever gets their own", () => {
    expect(() => getMyPlan(h.ctx(), h.anonymous)).toThrow(expect.objectContaining({ code: "unauthenticated" }));
    expect(getMyPlan(h.ctx(), h.as("member_free@test.local")).status).toBe("none");
  });

  it("a plan past its expiry date counts as expired before the job runs (AC-16.11)", () => {
    h.advance(30 * DAY);
    expect(view("member_active@test.local").status).toBe("expired");
  });
});

describe("US-06 plan request", () => {
  it("AC-06.01/02/04 monthly and yearly requests become pending and return payment guidance", () => {
    const result = submitPlanRequest(h.ctx(), h.as("member_free@test.local"), "monthly");
    expect(result.paymentInstructions).toBe(h.config.plans.paymentInstructions);
    expect(view("member_free@test.local")).toMatchObject({ status: "pending", pendingRequest: { cycle: "monthly" } });

    submitPlanRequest(h.ctx(), h.as("member_expired@test.local"), "yearly");
    expect(view("member_expired@test.local").pendingRequest?.cycle).toBe("yearly");
  });

  it("特商法 final confirmation: the confirmed amount is recorded; a stale amount is refused", () => {
    const monthly = planPrice("monthly").totalYen;
    expect(() => submitPlanRequest(h.ctx(), h.as("member_free@test.local"), "monthly", { shownPriceYen: monthly - 100 })).toThrow(
      expect.objectContaining({ code: "conflict", reason: "price_changed" })
    );
    expect(view("member_free@test.local").status).toBe("none");

    submitPlanRequest(h.ctx(), h.as("member_free@test.local"), "monthly", { shownPriceYen: monthly });
    expect(view("member_free@test.local").status).toBe("pending");
    const entry = listAuditLog(h.db, { action: "plan.request" }).rows[0];
    expect(entry.note).toBe(`monthly; confirmed ${monthly} JPY`);
  });

  it("charged amounts match the prices on the subscribe page (monthly as shown, yearly = 12 × per-month rate)", () => {
    const shown = plans.find((p) => p.id === "standard")!.price;
    expect(planPrice("monthly").totalYen).toBe(Number(shown.monthly.replace(/,/g, "")));
    expect(planPrice("yearly").totalYen).toBe(Number(shown.annual.replace(/,/g, "")) * 12);
  });

  it("申込みの撤回: a member withdraws their pending request, audited, and may apply again", () => {
    const email = "member_pending@test.local";
    const requestId = pendingRequestId(email);
    withdrawPlanRequest(h.ctx(), h.as(email));
    expect(view(email)).toMatchObject({ status: "none", pendingRequest: null });
    expect(h.db.select().from(planRequests).where(eq(planRequests.id, requestId)).get()).toMatchObject({ status: "withdrawn", processedBy: id(email) });
    expect(listAuditLog(h.db, { action: "plan.request_withdrawn" }).rows[0]).toMatchObject({ result: "success", note: "monthly; by the member" });
    // The admin queue no longer offers it; a new request is accepted.
    expect(listPlans(h.ctx(), h.as(ADMIN), { status: "pending" }).rows.map((r) => r.email)).not.toContain(email);
    submitPlanRequest(h.ctx(), h.as(email), "yearly");
    expect(view(email).pendingRequest?.cycle).toBe("yearly");
  });

  it("申込みの撤回 is refused once the plan is activated, and when there is nothing to withdraw", () => {
    const email = "member_pending@test.local";
    activatePlan(h.ctx(), h.as(ADMIN), pendingRequestId(email), { cycle: "monthly" });
    expect(() => withdrawPlanRequest(h.ctx(), h.as(email))).toThrow(expect.objectContaining({ code: "conflict", reason: "no_pending_request" }));
    expect(view(email).status).toBe("active");
    expect(() => withdrawPlanRequest(h.ctx(), h.as("member_free@test.local"))).toThrow(expect.objectContaining({ code: "conflict" }));
    expect(() => withdrawPlanRequest(h.ctx(), h.anonymous)).toThrow(expect.objectContaining({ code: "unauthenticated" }));
  });

  it("a member can only ever withdraw their own request", () => {
    // The service takes no request id: another member's pending request is out of reach.
    expect(() => withdrawPlanRequest(h.ctx(), h.as("member_free@test.local"))).toThrow(expect.objectContaining({ code: "conflict" }));
    expect(view("member_pending@test.local").status).toBe("pending");
  });

  it.each(["corporate", "free", "weekly", ""])("AC-06.03 rejects plan type %j", (cycle) => {
    expect(() => submitPlanRequest(h.ctx(), h.as("member_free@test.local"), cycle)).toThrow(expect.objectContaining({ code: "validation" }));
  });

  it("AC-06.07 a second pending request is refused, even with another cycle", () => {
    expect(() => submitPlanRequest(h.ctx(), h.as("member_pending@test.local"), "yearly")).toThrow(
      expect.objectContaining({ reason: "request_pending" })
    );
    expect(h.db.select().from(planRequests).where(eq(planRequests.userId, id("member_pending@test.local"))).all()).toHaveLength(1);
  });

  it("AC-06.09 anonymous is refused", () => {
    expect(() => submitPlanRequest(h.ctx(), h.anonymous, "monthly")).toThrow(expect.objectContaining({ code: "unauthenticated" }));
  });

  it("AC-06.10 a member whose plan is in effect cannot file a request (agreed)", () => {
    expect(() => submitPlanRequest(h.ctx(), h.as("member_active@test.local"), "monthly")).toThrow(
      expect.objectContaining({ reason: "plan_active" })
    );
  });

  it.each(["reporter1@test.local", "reviewer1@test.local"])("AC-06.11 %s gets 403 + audit", (email) => {
    const before = deniedCount();
    expect(() => submitPlanRequest(h.ctx(), h.as(email), "monthly")).toThrow(expect.objectContaining({ code: "forbidden" }));
    expect(deniedCount()).toBe(before + 1);
  });
});

describe("US-16 manual activation, renewal, cancellation", () => {
  it("AC-16.01 lists plans filterable by status and cycle", () => {
    submitPlanRequest(h.ctx(), h.as("member_free@test.local"), "yearly");
    const pendingMonthly = listPlans(h.ctx(), h.as(ADMIN), { status: "pending", cycle: "monthly" }).rows.map((r) => r.email);
    const pendingYearly = listPlans(h.ctx(), h.as(ADMIN), { status: "pending", cycle: "yearly" }).rows.map((r) => r.email);
    expect(pendingMonthly).toEqual(["member_pending@test.local"]);
    expect(pendingYearly).toEqual(["member_free@test.local"]);
    expect(listPlans(h.ctx(), h.as(ADMIN), { status: "expired" }).rows.map((r) => r.email)).toEqual(["member_expired@test.local"]);
  });

  it("AC-16.02/13 activates monthly from 2026-11-30 to 2026-12-30 with the note", () => {
    const requestId = pendingRequestId("member_pending@test.local");
    const result = activatePlan(h.ctx(), h.as(ADMIN), requestId, { cycle: "monthly", startOn: "2026-11-30", note: "CK-20261130-001" });
    expect(result).toMatchObject({ status: "active", cycle: "monthly", startedOn: "2026-11-30", expiresOn: "2026-12-30", note: "CK-20261130-001" });
    expect(listAuditLog(h.db, { action: "plan.activate" }).rows[0].note).toContain("CK-20261130-001");
  });

  it("AC-16.03/13 activates yearly without a note", () => {
    submitPlanRequest(h.ctx(), h.as("member_free@test.local"), "yearly");
    const result = activatePlan(h.ctx(), h.as("sysadmin1@test.local"), pendingRequestId("member_free@test.local"), { cycle: "yearly", startOn: "2026-11-30" });
    expect(result).toMatchObject({ expiresOn: "2027-11-30", note: null });
  });

  it("AC-16.05 renewing a plan in effect adds a cycle from the current expiry, start unchanged", () => {
    const before = view("member_active@test.local");
    const after = renewPlan(h.ctx(), h.as(ADMIN), id("member_active@test.local"), { cycle: "monthly" });
    expect(after).toMatchObject({ startedOn: before.startedOn, expiresOn: addCycle(before.expiresOn!, "monthly") });
    expect(listAuditLog(h.db, { action: "plan.renew" }).total).toBe(1);
  });

  it("AC-16.06 renewing an expired plan restarts from today", () => {
    const after = renewPlan(h.ctx(), h.as(ADMIN), id("member_expired@test.local"), { cycle: "monthly" });
    expect(after).toMatchObject({ status: "active", startedOn: "2026-11-30", expiresOn: "2026-12-30" });
  });

  it.each(["", "   "])("AC-16.07 cancel without a reason (%j) is rejected and not audited", (reason) => {
    expect(() => cancelPlan(h.ctx(), h.as(ADMIN), id("member_active@test.local"), { reason })).toThrow(
      expect.objectContaining({ code: "validation" })
    );
    expect(view("member_active@test.local").status).toBe("active");
    expect(listAuditLog(h.db, { action: "plan.cancel" }).total).toBe(0);
  });

  it("AC-16.08 cancel with a reason takes effect at once, reason kept", () => {
    const after = cancelPlan(h.ctx(), h.as(ADMIN), id("member_active@test.local"), { reason: "Hoàn tiền theo yêu cầu khách hàng" });
    expect(after).toMatchObject({ status: "cancelled", cancelledOn: "2026-11-30", cancelReason: "Hoàn tiền theo yêu cầu khách hàng" });
    expect(listAuditLog(h.db, { action: "plan.cancel" }).rows[0].note).toBe("Hoàn tiền theo yêu cầu khách hàng");
  });

  it("AC-16.09 the expiry job flips due plans and audits them as the system", () => {
    h.advance(30 * DAY);
    expect(expirePlans(h.ctx())).toBe(2); // member_active and member_expiring
    expect(h.db.select().from(subscriptions).where(eq(subscriptions.userId, id("member_active@test.local"))).get()?.status).toBe("expired");
    expect(listAuditLog(h.db, { action: "plan.expire" }).rows[0]).toMatchObject({ actorLabel: "system:plan-expiry", actorId: null });
    expect(expirePlans(h.ctx())).toBe(0);
  });

  it("AC-16.10 activating an already-processed request is refused and adds no cycle", () => {
    const requestId = pendingRequestId("member_pending@test.local");
    activatePlan(h.ctx(), h.as(ADMIN), requestId, { cycle: "monthly", startOn: "2026-11-30" });
    expect(() => activatePlan(h.ctx(), h.as("admin2@test.local"), requestId, { cycle: "monthly", startOn: "2026-11-30" })).toThrow(
      expect.objectContaining({ code: "conflict", reason: "already_processed" })
    );
    expect(view("member_pending@test.local").expiresOn).toBe("2026-12-30");
    expect(listAuditLog(h.db, { action: "plan.activate" }).total).toBe(1);
  });

  it("AC-16.11 rights follow the DB on the next request: same actor object, new plan state", () => {
    const actor = h.as("member_pending@test.local");
    expect(getMyPlan(h.ctx(), actor).status).toBe("pending");
    activatePlan(h.ctx(), h.as(ADMIN), pendingRequestId("member_pending@test.local"), { cycle: "monthly" });
    expect(getMyPlan(h.ctx(), actor).status).toBe("active");
  });

  it.each(["reviewer1@test.local", "reporter1@test.local", "member_active@test.local"])("AC-16.12 %s cannot manage plans", (email) => {
    const target = id("member_active@test.local");
    for (const call of [
      () => activatePlan(h.ctx(), h.as(email), pendingRequestId("member_pending@test.local"), { cycle: "monthly" }),
      () => renewPlan(h.ctx(), h.as(email), target, { cycle: "monthly" }),
      () => cancelPlan(h.ctx(), h.as(email), target, { reason: "x" }),
    ]) {
      const before = deniedCount();
      expect(call).toThrow(expect.objectContaining({ code: "forbidden" }));
      expect(deniedCount()).toBe(before + 1);
    }
    expect(view("member_active@test.local").status).toBe("active");
  });
});

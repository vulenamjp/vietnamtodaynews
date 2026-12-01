import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { TERMS_VERSION } from "@/content/legal/company";
import { listAuditLog } from "@/server/audit/audit-log";
import { acceptCurrentTerms, needsTermsConsent } from "@/server/auth/terms";
import { users } from "@/server/db/schema";
import { submitPlanRequest } from "@/server/plans/plans";
import { createHarness, type Harness } from "@/server/testing/test-context";

let h: Harness;
beforeEach(async () => {
  h = await createHarness();
});
afterEach(() => h.close());

const MEMBER = "member_free@test.local";
/** Simulates a member who agreed to an older version (or to none). */
const setVersion = (email: string, version: string | null) =>
  h.db.update(users).set({ termsVersion: version }).where(eq(users.email, email)).run();

describe("terms re-consent", () => {
  it("asks members on an older or missing version, never editorial staff or deleted accounts", () => {
    expect(needsTermsConsent(h.userRow(MEMBER))).toBe(false);
    setVersion(MEMBER, "2026-01-01");
    expect(needsTermsConsent(h.userRow(MEMBER))).toBe(true);
    setVersion(MEMBER, null);
    expect(needsTermsConsent(h.userRow(MEMBER))).toBe(true);
    for (const staff of ["sysadmin1@test.local", "admin1@test.local", "reviewer1@test.local", "reporter1@test.local"]) {
      setVersion(staff, null);
      expect(needsTermsConsent(h.userRow(staff)), staff).toBe(false);
    }
    expect(needsTermsConsent({ role: "member", termsVersion: null, deletedAt: h.now })).toBe(false);
  });

  it("accepting records the version and time, audits old → new, and is idempotent", () => {
    setVersion(MEMBER, "2026-01-01");
    h.advance(60_000);
    acceptCurrentTerms(h.ctx(), h.as(MEMBER), true);
    expect(h.userRow(MEMBER)).toMatchObject({ termsVersion: TERMS_VERSION, termsAcceptedAt: h.now });
    const entries = () => listAuditLog(h.db, { action: "account.terms_accepted" }).rows;
    expect(entries()).toHaveLength(1);
    expect(entries()[0].note).toBe(`2026-01-01 → ${TERMS_VERSION}`);
    acceptCurrentTerms(h.ctx(), h.as(MEMBER), true);
    expect(entries()).toHaveLength(1);
  });

  it("refuses without the checkbox and for anonymous callers", () => {
    setVersion(MEMBER, null);
    expect(() => acceptCurrentTerms(h.ctx(), h.as(MEMBER), false)).toThrow(expect.objectContaining({ code: "validation", fields: { acceptTerms: expect.any(String) } }));
    expect(h.userRow(MEMBER).termsVersion).toBeNull();
    expect(() => acceptCurrentTerms(h.ctx(), h.anonymous, true)).toThrow(expect.objectContaining({ code: "unauthenticated" }));
  });

  it("a new plan request (a new contract) needs the current terms", () => {
    setVersion(MEMBER, "2026-01-01");
    expect(() => submitPlanRequest(h.ctx(), h.as(MEMBER), "monthly")).toThrow(expect.objectContaining({ reason: "terms_outdated" }));
    acceptCurrentTerms(h.ctx(), h.as(MEMBER), true);
    expect(() => submitPlanRequest(h.ctx(), h.as(MEMBER), "monthly")).not.toThrow();
  });
});

import "server-only";

import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";

import { TERMS_VERSION } from "@/content/legal/company";
import { hashPassword } from "@/server/auth/password";
import type { Db } from "@/server/db/client";
import { planRequests, subscriptions, users, type Role, type UserStatus } from "@/server/db/schema";
import { addCycle, addDays, jstToday } from "@/server/plans/dates";

/**
 * TEST DATA ONLY — shared reference actors from section 11 of the user
 * stories. The passwords below are public sample values for test
 * environments and must never be used for real accounts.
 */

export type PlanFixture = "none" | "pending" | "active" | "expiring" | "expired" | "cancelled";

export type ActorFixture = {
  email: string;
  password: string;
  role: Role;
  status: UserStatus;
  displayName?: string;
  plan?: PlanFixture;
};

export const testActors = [
  { email: "sysadmin1@test.local", password: "SysAdmin#1-Test", role: "system-admin", status: "active", displayName: "システム管理者1" },
  { email: "sysadmin2@test.local", password: "SysAdmin#2-Test", role: "system-admin", status: "active", displayName: "システム管理者2" },
  { email: "admin1@test.local", password: "Admin#1-Test", role: "admin", status: "active", displayName: "管理者1" },
  { email: "admin2@test.local", password: "Admin#2-Test", role: "admin", status: "active", displayName: "管理者2" },
  { email: "reviewer1@test.local", password: "Reviewer#1-Test", role: "reviewer", status: "active", displayName: "レビュアー1" },
  { email: "reporter1@test.local", password: "Reporter#1-Test", role: "reporter", status: "active", displayName: "山田記者" },
  { email: "reporter2@test.local", password: "Reporter#2-Test", role: "reporter", status: "active", displayName: "佐藤記者" },
  { email: "member_free@test.local", password: "Member#Free-Test", role: "member", status: "active", plan: "none" },
  { email: "member_pending@test.local", password: "Member#Pending-Test", role: "member", status: "active", plan: "pending" },
  { email: "member_active@test.local", password: "Member#Active-Test", role: "member", status: "active", plan: "active" },
  { email: "member_expiring@test.local", password: "Member#Expiring-Test", role: "member", status: "active", plan: "expiring" },
  { email: "member_expired@test.local", password: "Member#Expired-Test", role: "member", status: "active", plan: "expired" },
  { email: "member_cancelled@test.local", password: "Member#Cancelled-Test", role: "member", status: "active", plan: "cancelled" },
  { email: "member_locked@test.local", password: "Member#Locked-Test", role: "member", status: "locked", plan: "none" },
] as const satisfies readonly ActorFixture[];

export type TestActorEmail = (typeof testActors)[number]["email"];

/**
 * Plan rows per fixture. Dates follow section 11 where they are fixed in the
 * past (expired 2026-10-31, cancelled 2026-11-10); "active" and "expiring"
 * are placed relative to `now` so they stay in effect whenever tests run.
 */
function planRows(plan: PlanFixture, userId: string, now: Date) {
  const today = jstToday(now);
  const sub = (cycle: "monthly", status: "active" | "expired" | "cancelled", startedOn: string, extra = {}) => ({
    userId,
    cycle,
    status,
    startedOn,
    expiresOn: addCycle(startedOn, cycle),
    updatedAt: now,
    ...extra,
  });
  switch (plan) {
    case "pending":
      return { request: { id: randomUUID(), userId, cycle: "monthly" as const, status: "pending" as const, createdAt: now } };
    case "active":
      return { subscription: sub("monthly", "active", addDays(today, -5)) };
    case "expiring": {
      const expiresOn = addDays(today, 7);
      return { subscription: { ...sub("monthly", "active", addDays(expiresOn, -30)), expiresOn } };
    }
    case "expired":
      return { subscription: { ...sub("monthly", "expired", "2026-10-01"), expiresOn: "2026-10-31" } };
    case "cancelled":
      return { subscription: sub("monthly", "cancelled", "2026-11-01", { cancelledOn: "2026-11-10", cancelReason: "テストデータ" }) };
    default:
      return {};
  }
}

/** Inserts every test actor (skipping emails that already exist). Returns email → user id. */
export async function seedTestActors(db: Db, options: { now?: Date } = {}): Promise<Map<TestActorEmail, string>> {
  const now = options.now ?? new Date();
  const hashed = await Promise.all(
    testActors.map(async (actor) => ({ actor, passwordHash: await hashPassword(actor.password) }))
  );

  const ids = new Map<TestActorEmail, string>();
  db.transaction((tx) => {
    for (const { actor, passwordHash } of hashed) {
      const existing = tx.select({ id: users.id }).from(users).where(eq(users.email, actor.email)).get();
      if (existing) {
        ids.set(actor.email, existing.id);
        // Fixture members always stand on the current terms, so suites are not sent to /terms/accept.
        if (actor.role === "member") tx.update(users).set({ termsVersion: TERMS_VERSION, termsAcceptedAt: now }).where(eq(users.id, existing.id)).run();
        continue;
      }
      const id = randomUUID();
      tx.insert(users)
        .values({
          id,
          email: actor.email,
          displayName: "displayName" in actor ? actor.displayName : null,
          passwordHash,
          role: actor.role,
          status: actor.status,
          emailVerifiedAt: now,
          createdAt: now,
          ...(actor.role === "member" ? { termsVersion: TERMS_VERSION, termsAcceptedAt: now } : {}),
        })
        .run();
      ids.set(actor.email, id);

      const rows = "plan" in actor ? planRows(actor.plan, id, now) : {};
      if (rows.request) tx.insert(planRequests).values(rows.request).run();
      if (rows.subscription) tx.insert(subscriptions).values(rows.subscription).run();
    }
  });
  return ids;
}

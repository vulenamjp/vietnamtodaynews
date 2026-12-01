import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { deleteAccount } from "@/server/accounts/accounts";
import { auditLog, emailOutbox, planNotifications, subscriptions, users } from "@/server/db/schema";
import { OutboxMailer, type Mailer, type OutgoingMail } from "@/server/mail/mailer";
import { addDays } from "@/server/plans/dates";
import { sendPlanNotifications } from "@/server/plans/notifications";
import { renewPlan } from "@/server/plans/plans";
import { createHarness, DAY, type Harness } from "@/server/testing/test-context";

let h: Harness;
beforeEach(async () => {
  h = await createHarness(); // today = 2026-11-30 JST; member_expiring expires 2026-12-07 (7 days)
});
afterEach(() => h.close());

const EXPIRING = "member_expiring@test.local";
const run = (mailer?: Mailer) => sendPlanNotifications({ db: h.db, now: h.now, config: h.config, mailer: mailer ?? new OutboxMailer(h.db, () => h.now) });
const mails = (to: string, subject: string) => h.mailTo(to).filter((m) => m.subject.includes(subject));
const reminders = (to: string) => mails(to, "有効期限が近づいています");
const expiryNotices = (to: string) => mails(to, "有効期限が終了しました");
const setExpiry = (email: string, expiresOn: string, status: "active" | "expired" | "cancelled" = "active") =>
  h.db.update(subscriptions).set({ expiresOn, status }).where(eq(subscriptions.userId, h.userRow(email).id)).run();

describe("US-62 plan expiry reminder", () => {
  it("AC-62.01/07 one reminder at exactly 7 days left; only the plan date and links", async () => {
    await run();
    const [mail] = reminders(EXPIRING);
    expect(reminders(EXPIRING)).toHaveLength(1);
    expect(mail.text).toContain("2026年12月7日");
    expect(mail.text).toContain("残り7日");
    expect(mail.text).toContain("http://localhost:3000/account#plan");
    // Nothing but this member's plan: no other address, no article text.
    expect(mail.text).not.toMatch(/@test\.local/);
    expect(mail.text).not.toContain("<p>");
  });

  it("AC-62.02 no reminder at 8 days left", async () => {
    h.advance(-DAY);
    await run();
    expect(reminders(EXPIRING)).toHaveLength(0);
  });

  it("AC-62.03 sent only once per plan period", async () => {
    await run();
    await run();
    h.advance(DAY);
    await run();
    expect(reminders(EXPIRING)).toHaveLength(1);
    expect(h.db.select().from(planNotifications).where(eq(planNotifications.kind, "reminder")).all()).toHaveLength(1);
  });

  it("AC-62.04 a renewal starts a new period with its own reminder", async () => {
    await run();
    const renewed = renewPlan(h.ctx(), h.as("admin1@test.local"), h.userRow(EXPIRING).id, { cycle: "monthly" });
    h.setNow(new Date(`${addDays(renewed.expiresOn!, -7)}T03:00:00Z`));
    await run();
    expect(reminders(EXPIRING)).toHaveLength(2);
  });

  it("AC-62.05 one expiry notice the day after expiry, never repeated (ASM-10)", async () => {
    setExpiry("member_free@test.local", "2026-11-29", "expired"); // no subscription row: ignored
    setExpiry("member_expired@test.local", "2026-11-29", "expired");
    await run();
    await run();
    const notices = expiryNotices("member_expired@test.local");
    expect(notices).toHaveLength(1);
    expect(notices[0].text).toContain("2026年11月29日");
    expect(notices[0].text).toContain("/subscribe");
    // Old expiries (before the catch-up window) are not mailed.
    expect(expiryNotices("member_cancelled@test.local")).toHaveLength(0);
  });

  it("AC-62.06 nothing for cancelled plans, locked or deleted accounts", async () => {
    setExpiry("member_cancelled@test.local", "2026-12-07", "cancelled");
    setExpiry("member_active@test.local", "2026-12-07");
    h.db.update(users).set({ status: "locked" }).where(eq(users.id, h.userRow("member_active@test.local").id)).run();
    deleteAccount(h.ctx(), h.as("admin1@test.local"), h.userRow(EXPIRING).id);
    await run();
    expect(h.db.select().from(emailOutbox).all().filter((m) => m.subject.includes("プランの有効期限"))).toHaveLength(0);
  });

  it("AC-62.08 a failed send is audited and retried on the next tick", async () => {
    const outbox = new OutboxMailer(h.db, () => h.now);
    let failures = 1;
    const flaky: Mailer = {
      send(mail: OutgoingMail) {
        if (failures-- > 0) throw new Error("SMTP 421 try again later");
        outbox.send(mail);
      },
    };
    await run(flaky);
    expect(reminders(EXPIRING)).toHaveLength(0);
    await run(flaky);
    expect(reminders(EXPIRING)).toHaveLength(1);
    const audit = h.db.select().from(auditLog).where(and(eq(auditLog.action, "notification.failed"))).all();
    expect(audit).toHaveLength(1);
    expect(audit[0].note).toContain("SMTP 421");
    expect(h.db.select().from(auditLog).where(eq(auditLog.action, "notification.plan_reminder")).all()).toHaveLength(1);
  });
});

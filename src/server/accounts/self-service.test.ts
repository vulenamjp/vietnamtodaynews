import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { confirmEmailChange, deleteOwnAccount, emailChangeRequestedMessage, requestEmailChange } from "@/server/accounts/self-service";
import { listAuditLog } from "@/server/audit/audit-log";
import { login } from "@/server/auth/login";
import { createSession, resolveSession } from "@/server/auth/sessions";
import { planRequests, savedArticles, users } from "@/server/db/schema";
import { setSaved } from "@/server/reading/reading";
import { makeArticle } from "@/server/testing/article-fixtures";
import { createHarness, DAY, type Harness } from "@/server/testing/test-context";

let h: Harness;
beforeEach(async () => {
  h = await createHarness();
});
afterEach(() => h.close());

const FREE = "member_free@test.local";
const FREE_PW = "Member#Free-Test";
const NEW = "new-address@test.local";
const signIn = (email: string, password: string) => login(h.ctx(), { email, password, remember: false });
const audits = (action: string, result?: "success" | "denied") => listAuditLog(h.db, { action, result }).total;

describe("US-63 change my email", () => {
  it("AC-63.01 the current password is required; a wrong one is refused and audited", async () => {
    await expect(requestEmailChange(h.ctx(), h.as(FREE), { currentPassword: "wrong-pass", newEmail: NEW })).rejects.toMatchObject({
      code: "validation",
      fields: { currentPassword: expect.any(String) },
    });
    expect(h.mailTo(NEW)).toHaveLength(0);
    expect(audits("account.email_change_requested", "denied")).toBe(1);
  });

  it("AC-63.02 the link goes to the new address; the old one stays until confirmed", async () => {
    const result = await requestEmailChange(h.ctx(), h.as(FREE), { currentPassword: FREE_PW, newEmail: ` ${NEW.toUpperCase()} ` });
    expect(result.message).toBe(emailChangeRequestedMessage);
    expect(h.mailTo(NEW)).toHaveLength(1);
    expect(h.userRow(FREE).email).toBe(FREE);
    expect((await signIn(FREE, FREE_PW)).ok).toBe(true);
  });

  it("AC-63.03 confirming switches the address and notifies the old one (no undo link, ASM-11)", async () => {
    const id = h.userRow(FREE).id;
    await requestEmailChange(h.ctx(), h.as(FREE), { currentPassword: FREE_PW, newEmail: NEW });
    expect(confirmEmailChange(h.ctx(), h.anonymous, h.lastLinkToken(NEW)!)).toEqual({ email: NEW });

    expect(h.db.select().from(users).where(eq(users.id, id)).get()?.email).toBe(NEW);
    expect((await signIn(NEW, FREE_PW)).ok).toBe(true);
    expect((await signIn(FREE, FREE_PW)).ok).toBe(false);
    const [notice] = h.mailTo(FREE).filter((m) => m.subject.includes("メールアドレスが変更されました"));
    expect(notice.text).toContain("ne*********@test.local");
    expect(notice.text).toContain(h.config.supportEmail);
    expect(notice.text).not.toMatch(/token=/);
    expect(audits("account.email_changed", "success")).toBe(1);
  });

  it("AC-63.04 an address in use gets the same answer and no mail", async () => {
    const before = h.mailTo("member_active@test.local").length;
    const result = await requestEmailChange(h.ctx(), h.as(FREE), { currentPassword: FREE_PW, newEmail: "member_active@test.local" });
    expect(result.message).toBe(emailChangeRequestedMessage);
    expect(h.mailTo("member_active@test.local")).toHaveLength(before);
    expect(h.userRow(FREE).email).toBe(FREE);
  });

  it("an address taken between request and confirmation is refused at confirmation", async () => {
    await requestEmailChange(h.ctx(), h.as(FREE), { currentPassword: FREE_PW, newEmail: NEW });
    const token = h.lastLinkToken(NEW)!;
    h.db.update(users).set({ email: NEW }).where(eq(users.id, h.userRow("member_pending@test.local").id)).run();
    expect(() => confirmEmailChange(h.ctx(), h.anonymous, token)).toThrow(expect.objectContaining({ reason: "email_taken" }));
    expect(h.userRow(FREE).email).toBe(FREE);
  });

  it("AC-63.05 expired and reused links do not work", async () => {
    await requestEmailChange(h.ctx(), h.as(FREE), { currentPassword: FREE_PW, newEmail: NEW });
    const token = h.lastLinkToken(NEW)!;
    h.advance(DAY + 1);
    expect(() => confirmEmailChange(h.ctx(), h.anonymous, token)).toThrow(expect.objectContaining({ reason: "invalid_link" }));
    expect(h.userRow(FREE).email).toBe(FREE);

    h.advance(-(DAY + 1));
    await requestEmailChange(h.ctx(), h.as(FREE), { currentPassword: FREE_PW, newEmail: NEW });
    const fresh = h.lastLinkToken(NEW)!;
    confirmEmailChange(h.ctx(), h.anonymous, fresh);
    expect(() => confirmEmailChange(h.ctx(), h.anonymous, fresh)).toThrow(expect.objectContaining({ reason: "invalid_link" }));
  });

  it("AC-63.06 other sessions end; the confirming session is kept", async () => {
    const id = h.userRow(FREE).id;
    const mine = createSession(h.ctx(), id, false);
    const other = createSession(h.ctx(), id, true);
    await requestEmailChange(h.ctx(), h.as(FREE, mine.sessionId), { currentPassword: FREE_PW, newEmail: NEW });
    confirmEmailChange(h.ctx(), h.as(FREE, mine.sessionId), h.lastLinkToken(NEW)!);
    expect(resolveSession(h.db, mine.token, h.now)).not.toBeNull();
    expect(resolveSession(h.db, other.token, h.now)).toBeNull();
  });

  it("rejects malformed and unchanged addresses, and anonymous callers", async () => {
    await expect(requestEmailChange(h.ctx(), h.as(FREE), { currentPassword: FREE_PW, newEmail: "not-an-email" })).rejects.toMatchObject({ reason: "invalid_email" });
    await expect(requestEmailChange(h.ctx(), h.as(FREE), { currentPassword: FREE_PW, newEmail: FREE })).rejects.toMatchObject({ reason: "same_email" });
    await expect(requestEmailChange(h.ctx(), h.anonymous, { currentPassword: "x", newEmail: NEW })).rejects.toMatchObject({ code: "unauthenticated" });
  });
});

describe("US-64 delete my account", () => {
  const ACTIVE = "member_active@test.local";
  const ACTIVE_PW = "Member#Active-Test";

  it("AC-64.01/04 password + confirmation delete the account and end every session", async () => {
    const id = h.userRow(ACTIVE).id;
    const a = createSession(h.ctx(), id, false);
    const b = createSession(h.ctx(), id, true);
    await deleteOwnAccount(h.ctx(), h.as(ACTIVE, a.sessionId), { password: ACTIVE_PW, confirmed: true });

    const row = h.db.select().from(users).where(eq(users.id, id)).get()!;
    expect(row.deletedAt).not.toBeNull();
    expect(row.email).not.toBe(ACTIVE); // the address is free again
    expect(resolveSession(h.db, a.token, h.now)).toBeNull();
    expect(resolveSession(h.db, b.token, h.now)).toBeNull();
    expect(await signIn(ACTIVE, ACTIVE_PW)).toMatchObject({ ok: false, reason: "invalid" });
    const [record] = listAuditLog(h.db, { action: "account.self_delete" }).rows;
    expect(record).toMatchObject({ actorId: id, result: "success", note: "remaining paid period forfeited" });
    expect(h.mailTo(ACTIVE).some((m) => m.subject.includes("退会手続きが完了しました"))).toBe(true);
  });

  it("AC-64.02 a wrong password or a missing confirmation deletes nothing", async () => {
    await expect(deleteOwnAccount(h.ctx(), h.as(ACTIVE), { password: "wrong", confirmed: true })).rejects.toMatchObject({ fields: { password: expect.any(String) } });
    await expect(deleteOwnAccount(h.ctx(), h.as(ACTIVE), { password: ACTIVE_PW, confirmed: false })).rejects.toMatchObject({ fields: { confirm: expect.any(String) } });
    expect(h.userRow(ACTIVE).deletedAt).toBeNull();
  });

  it("AC-64.05 saved articles are removed and a pending plan request is withdrawn", async () => {
    const PENDING = "member_pending@test.local";
    const id = h.userRow(PENDING).id;
    const article = await makeArticle(h, "reporter1@test.local", "saved-story", "published");
    setSaved(h.ctx(), h.as(PENDING), article, true);
    await deleteOwnAccount(h.ctx(), h.as(PENDING), { password: "Member#Pending-Test", confirmed: true });
    expect(h.db.select().from(savedArticles).where(eq(savedArticles.userId, id)).all()).toHaveLength(0);
    expect(h.db.select().from(planRequests).where(and(eq(planRequests.userId, id), eq(planRequests.status, "pending"))).all()).toHaveLength(0);
  });

  it("AC-64.06 editorial accounts cannot delete themselves (PERM-25)", async () => {
    for (const email of ["reporter1@test.local", "admin1@test.local"]) {
      await expect(deleteOwnAccount(h.ctx(), h.as(email), { password: "irrelevant", confirmed: true })).rejects.toMatchObject({ code: "forbidden" });
      expect(h.userRow(email).deletedAt).toBeNull();
    }
    const denied = listAuditLog(h.db, { action: "auth.permission_denied" }).rows.filter((r) => r.note === "account.self_delete");
    expect(denied).toHaveLength(2);
  });

  it("the same address can register again after deletion", async () => {
    await deleteOwnAccount(h.ctx(), h.as(FREE), { password: FREE_PW, confirmed: true });
    expect(h.db.select().from(users).where(eq(users.email, FREE)).get()).toBeUndefined();
  });
});

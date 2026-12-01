// TEST DATA: sample credentials from section 11 of the user stories.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { TERMS_VERSION } from "@/content/legal/company";
import { listAuditLog } from "@/server/audit/audit-log";
import { login, loginMessages } from "@/server/auth/login";
import { verifyPassword } from "@/server/auth/password";
import { changePassword, requestPasswordReset, resetPassword, resetRequestedMessage } from "@/server/auth/password-flows";
import { register, registrationReceivedMessage, verifyEmail } from "@/server/auth/registration";
import { invalidateSession, resolveSession } from "@/server/auth/sessions";
import { users } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { submitPlanRequest } from "@/server/plans/plans";
import { createHarness, MINUTE, type Harness } from "@/server/testing/test-context";

let h: Harness;
beforeEach(async () => {
  h = await createHarness();
});
afterEach(() => h.close());

const ACTIVE = "member_active@test.local";
const ACTIVE_PW = "Member#Active-Test";
const WRONG = "Wrong#Pass-1";

const signIn = (email = ACTIVE, password = ACTIVE_PW, remember = false, ip?: string) =>
  login(h.ctx(ip ? { ip } : {}), { email, password, remember });

const auditActions = () => listAuditLog(h.db, { pageSize: 100 }).rows.map((r) => r.action);

describe("US-01 login", () => {
  it("AC-01.01/02/14 correct credentials open a session immediately, no second factor", async () => {
    const result = await signIn();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(resolveSession(h.db, result.session.token, h.now)?.user.email).toBe(ACTIVE);

    for (const [email, pw] of [["admin1@test.local", "Admin#1-Test"], ["sysadmin1@test.local", "SysAdmin#1-Test"]]) {
      expect((await signIn(email, pw)).ok).toBe(true);
    }
  });

  it("AC-01.03/04 wrong password and unknown email give the identical message and no session", async () => {
    const wrongPw = await signIn(ACTIVE, WRONG);
    const unknown = await signIn("not-exist@test.local", "anything");
    expect(wrongPw).toEqual({ ok: false, reason: "invalid", message: loginMessages.invalid });
    expect(unknown).toEqual(wrongPw);
    expect(auditActions().filter((a) => a === "auth.login_failed")).toHaveLength(2);
  });

  it("AC-01.05 four failures then the correct password succeeds and resets the counter", async () => {
    for (let i = 0; i < 4; i++) expect((await signIn(ACTIVE, WRONG)).ok).toBe(false);
    expect((await signIn()).ok).toBe(true);
    expect(h.userRow(ACTIVE).failedLoginCount).toBe(0);
  });

  it("AC-01.06 the 5th failure within 15 minutes locks sign-in for 15 minutes and is audited twice", async () => {
    for (let i = 0; i < 4; i++) await signIn(ACTIVE, WRONG);
    const fifth = await signIn(ACTIVE, WRONG);

    expect(fifth).toMatchObject({ ok: false, reason: "temporarily_locked" });
    expect(h.userRow(ACTIVE).loginLockedUntil?.getTime()).toBe(h.now.getTime() + 15 * MINUTE);
    const actions = auditActions();
    expect(actions.filter((a) => a === "auth.login_failed")).toHaveLength(5);
    expect(actions).toContain("auth.login_locked");
  });

  it("AC-01.07/08 during the lock even the correct password fails without extending it; after it, sign-in works", async () => {
    for (let i = 0; i < 5; i++) await signIn(ACTIVE, WRONG);
    const lockedUntil = h.userRow(ACTIVE).loginLockedUntil!;

    h.advance(1 * MINUTE);
    expect((await signIn()).ok).toBe(false);
    h.advance(13 * MINUTE); // minute 14
    expect(await signIn()).toMatchObject({ ok: false, reason: "temporarily_locked" });
    expect(h.userRow(ACTIVE).loginLockedUntil).toEqual(lockedUntil);

    h.setNow(new Date(lockedUntil.getTime() + 1000)); // 15 min + ε
    expect((await signIn()).ok).toBe(true);
    expect(h.userRow(ACTIVE).failedLoginCount).toBe(0);
  });

  it("AC-01.15 failures spread beyond the 15-minute window do not lock", async () => {
    for (let i = 0; i < 4; i++) await signIn(ACTIVE, WRONG);
    h.advance(16 * MINUTE);
    expect(await signIn(ACTIVE, WRONG)).toMatchObject({ reason: "invalid" });
    expect(h.userRow(ACTIVE)).toMatchObject({ failedLoginCount: 1, loginLockedUntil: null });
    expect((await signIn()).ok).toBe(true);
  });

  it("AC-01.09 one IP failing across many accounts is throttled; a clean IP still signs in", async () => {
    h = await createHarness({ config: { LOGIN_IP_MAX_FAILURES: "6" } });
    const emails = ["member_free@test.local", "member_pending@test.local", "member_expired@test.local"];
    for (let i = 0; i < 6; i++) await signIn(emails[i % 3], WRONG, false, "203.0.113.9");

    expect(await signIn(ACTIVE, ACTIVE_PW, false, "203.0.113.9")).toMatchObject({ ok: false, reason: "rate_limited" });
    expect((await signIn(ACTIVE, ACTIVE_PW, false, "203.0.113.10")).ok).toBe(true);
    expect(auditActions()).toContain("auth.rate_limited");
  });

  it("AC-01.10/11 remember-me lasts 30 days server-side; otherwise a short session", async () => {
    const remembered = await signIn(ACTIVE, ACTIVE_PW, true);
    const plain = await signIn(ACTIVE, ACTIVE_PW, false);
    if (!remembered.ok || !plain.ok) throw new Error("login failed");

    expect(remembered.session).toMatchObject({ remember: true });
    expect(remembered.session.expiresAt.getTime() - h.now.getTime()).toBe(30 * 24 * 60 * MINUTE);
    expect(plain.session.remember).toBe(false);

    h.advance(30 * 24 * 60 * MINUTE - MINUTE);
    expect(resolveSession(h.db, remembered.session.token, h.now)).not.toBeNull();
    expect(resolveSession(h.db, plain.session.token, h.now)).toBeNull();
    h.advance(2 * MINUTE);
    expect(resolveSession(h.db, remembered.session.token, h.now)).toBeNull();
  });

  it("AC-01.12 an administratively locked account cannot sign in, with a lock message", async () => {
    const result = await signIn("member_locked@test.local", "Member#Locked-Test");
    expect(result).toEqual({ ok: false, reason: "account_locked", message: loginMessages.accountLocked });
    expect(await signIn("member_locked@test.local", WRONG)).toEqual(result);
  });

  it("AC-01.13 passwords are stored as hashes", async () => {
    const stored = h.userRow(ACTIVE).passwordHash;
    expect(stored).not.toContain(ACTIVE_PW);
    expect(await verifyPassword(ACTIVE_PW, stored)).toBe(true);
  });

  it("email is case-insensitive", async () => {
    expect((await signIn("  Member_Active@Test.Local ")).ok).toBe(true);
  });
});

describe("US-02 logout", () => {
  it("AC-02.02 the server invalidates the session; the old cookie no longer works", async () => {
    const result = await signIn();
    if (!result.ok) throw new Error();
    invalidateSession(h.db, result.session.sessionId, h.now);
    expect(resolveSession(h.db, result.session.token, h.now)).toBeNull();
  });

  it("AC-02.06 logging out an already-expired session is harmless", async () => {
    const result = await signIn();
    if (!result.ok) throw new Error();
    h.advance(13 * 60 * MINUTE);
    expect(() => invalidateSession(h.db, result.session.sessionId, h.now)).not.toThrow();
  });
});

describe("US-03 registration", () => {
  const NEW = "newmember@test.local";

  it("AC-03.01/07 creates an unverified member with no plan and a hashed password, and mails a link", async () => {
    const result = await register(h.ctx(), h.anonymous, { email: NEW, password: "NewMember#1-Test", acceptTerms: true });
    expect(result.message).toBe(registrationReceivedMessage);
    const user = h.userRow(NEW);
    expect(user).toMatchObject({ role: "member", emailVerifiedAt: null });
    expect(user.passwordHash).not.toContain("NewMember#1-Test");
    expect(h.mailTo(NEW)).toHaveLength(1);
  });

  it("AC-03.02/03 plan request is blocked until the email is verified", async () => {
    await register(h.ctx(), h.anonymous, { email: NEW, password: "NewMember#1-Test", acceptTerms: true });
    expect(() => submitPlanRequest(h.ctx(), h.as(NEW), "monthly")).toThrow(/メールアドレスの確認/);

    verifyEmail(h.ctx(), h.lastLinkToken(NEW)!);
    expect(h.userRow(NEW).emailVerifiedAt).not.toBeNull();
    expect(() => submitPlanRequest(h.ctx(), h.as(NEW), "monthly")).not.toThrow();
  });

  it("AC-03.04/05/06 a duplicate email: same response, no second account, owner notified, nothing changed", async () => {
    const before = h.userRow(ACTIVE);
    const dup = await register(h.ctx(), h.anonymous, { email: ACTIVE, password: "Different#Pass-1", acceptTerms: true });
    const fresh = await register(h.ctx(), h.anonymous, { email: "brand-new@test.local", password: "Brand#New-Test-1", acceptTerms: true });

    expect(dup).toEqual(fresh);
    expect(h.db.select().from(users).where(eq(users.email, ACTIVE)).all()).toHaveLength(1);
    expect(h.userRow(ACTIVE)).toEqual(before);
    expect(h.mailTo(ACTIVE).at(-1)?.subject).toContain("会員登録");
  });

  it.each(["not-an-email", "a@", "@test.local"])("AC-03.09 rejects malformed email %s without creating or mailing", async (email) => {
    await expect(register(h.ctx(), h.anonymous, { email, password: "Valid#Pass-123", acceptTerms: true })).rejects.toMatchObject({ code: "validation" });
    expect(h.mailTo(email)).toHaveLength(0);
  });

  it("AC-03.10 a role sent with the request is ignored", async () => {
    const input = { email: NEW, password: "NewMember#1-Test", acceptTerms: true, role: "system-admin" } as Parameters<typeof register>[2];
    await register(h.ctx(), h.anonymous, input);
    expect(h.userRow(NEW).role).toBe("member");
  });

  it("terms consent: refused without the checkbox — nothing created, nothing mailed", async () => {
    await expect(register(h.ctx(), h.anonymous, { email: NEW, password: "NewMember#1-Test", acceptTerms: false })).rejects.toMatchObject({
      code: "validation",
      reason: "terms_not_accepted",
      fields: { acceptTerms: expect.any(String) },
    });
    expect(h.db.select().from(users).where(eq(users.email, NEW)).all()).toHaveLength(0);
    expect(h.mailTo(NEW)).toHaveLength(0);
  });

  it("terms consent: an existing address without consent gets the same refusal (no account enumeration)", async () => {
    const existing = register(h.ctx(), h.anonymous, { email: ACTIVE, password: "Different#Pass-1", acceptTerms: false });
    await expect(existing).rejects.toMatchObject({ reason: "terms_not_accepted" });
    expect(h.mailTo(ACTIVE).filter((m) => m.subject.includes("会員登録"))).toHaveLength(0);
  });

  it("terms consent: version and time are stored on the account and in the audit log", async () => {
    await register(h.ctx(), h.anonymous, { email: NEW, password: "NewMember#1-Test", acceptTerms: true });
    expect(h.userRow(NEW)).toMatchObject({ termsVersion: TERMS_VERSION, termsAcceptedAt: h.now });
    const entry = listAuditLog(h.db, { action: "account.register" }).rows[0];
    expect(entry).toMatchObject({ note: `accepted terms ${TERMS_VERSION}`, ip: "198.51.100.1" });
  });

  it("AC-03.08 a signed-in user cannot register another account", async () => {
    await expect(register(h.ctx(), h.as(ACTIVE), { email: NEW, password: "NewMember#1-Test", acceptTerms: true })).rejects.toMatchObject({
      code: "conflict",
      reason: "already_signed_in",
    });
  });
});

describe("US-04 password reset and change", () => {
  const NEW_PW = "Member#New-Test-2";

  it("AC-04.01/02 same message for known and unknown email; only the known one gets mail", () => {
    expect(requestPasswordReset(h.ctx(), ACTIVE).message).toBe(resetRequestedMessage);
    expect(requestPasswordReset(h.ctx(), "not-exist@test.local").message).toBe(resetRequestedMessage);
    expect(h.mailTo(ACTIVE)).toHaveLength(1);
    expect(h.mailTo("not-exist@test.local")).toHaveLength(0);
  });

  it("AC-04.03/04 a link works at minute 59 and fails at minute 61", async () => {
    requestPasswordReset(h.ctx(), ACTIVE);
    const token = h.lastLinkToken(ACTIVE)!;
    h.advance(61 * MINUTE);
    await expect(resetPassword(h.ctx(), token, NEW_PW)).rejects.toMatchObject({ reason: "invalid_link" });
    expect((await signIn()).ok).toBe(true);

    requestPasswordReset(h.ctx(), ACTIVE);
    const fresh = h.lastLinkToken(ACTIVE)!;
    h.advance(59 * MINUTE);
    await resetPassword(h.ctx(), fresh, NEW_PW);
    expect((await signIn(ACTIVE, NEW_PW)).ok).toBe(true);
    expect((await signIn(ACTIVE, ACTIVE_PW)).ok).toBe(false);
  });

  it("AC-04.05 a link works only once", async () => {
    requestPasswordReset(h.ctx(), ACTIVE);
    const token = h.lastLinkToken(ACTIVE)!;
    await resetPassword(h.ctx(), token, NEW_PW);
    await expect(resetPassword(h.ctx(), token, "Another#Pass-3")).rejects.toBeInstanceOf(AppError);
    expect((await signIn(ACTIVE, NEW_PW)).ok).toBe(true);
  });

  it("AC-04.06 requesting a new link invalidates the previous one", async () => {
    requestPasswordReset(h.ctx(), ACTIVE);
    const first = h.lastLinkToken(ACTIVE)!;
    requestPasswordReset(h.ctx(), ACTIVE);
    const second = h.lastLinkToken(ACTIVE)!;
    await expect(resetPassword(h.ctx(), first, NEW_PW)).rejects.toMatchObject({ reason: "invalid_link" });
    await resetPassword(h.ctx(), second, NEW_PW);
  });

  it("AC-04.07 a reset ends every session", async () => {
    const a = await signIn();
    const b = await signIn();
    if (!a.ok || !b.ok) throw new Error();
    requestPasswordReset(h.ctx(), ACTIVE);
    await resetPassword(h.ctx(), h.lastLinkToken(ACTIVE)!, NEW_PW);
    expect(resolveSession(h.db, a.session.token, h.now)).toBeNull();
    expect(resolveSession(h.db, b.session.token, h.now)).toBeNull();
  });

  it("AC-04.08 changing requires the correct current password", async () => {
    await expect(
      changePassword(h.ctx(), h.as(ACTIVE), { currentPassword: WRONG, newPassword: NEW_PW })
    ).rejects.toMatchObject({ fields: { currentPassword: expect.any(String) } });
    expect((await signIn()).ok).toBe(true);
  });

  it("AC-04.09/10 a change keeps the current session, ends the others, stores only a hash", async () => {
    const a = await signIn();
    const b = await signIn();
    if (!a.ok || !b.ok) throw new Error();
    await changePassword(h.ctx(), h.as(ACTIVE, a.session.sessionId), { currentPassword: ACTIVE_PW, newPassword: NEW_PW });

    expect(resolveSession(h.db, a.session.token, h.now)).not.toBeNull();
    expect(resolveSession(h.db, b.session.token, h.now)).toBeNull();
    expect(h.userRow(ACTIVE).passwordHash).not.toContain(NEW_PW);
    expect((await signIn(ACTIVE, NEW_PW)).ok).toBe(true);
  });

  it("AC-04.11 a locked account can reset but still cannot sign in", async () => {
    const LOCKED = "member_locked@test.local";
    requestPasswordReset(h.ctx(), LOCKED);
    await resetPassword(h.ctx(), h.lastLinkToken(LOCKED)!, NEW_PW);
    expect(await signIn(LOCKED, NEW_PW)).toMatchObject({ ok: false, reason: "account_locked" });
  });
});

import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { checkRegistrationForm, issueFormToken } from "@/server/auth/bot-guard";
import { canonicalEmail, isDisposableEmail } from "@/server/auth/email-identity";
import { requestPasswordReset, resetRequestedMessage } from "@/server/auth/password-flows";
import { register, registrationReceivedMessage, resendVerification, verifyEmail } from "@/server/auth/registration";
import { auditLog, users } from "@/server/db/schema";
import { createHarness, type Harness } from "@/server/testing/test-context";

/** Sign-up abuse protection: rate limits, bonus per mailbox / per IP, invisible bot checks. */

let h: Harness;
beforeEach(async () => {
  h = await createHarness();
});
afterEach(() => h.close());

const PASSWORD = "Abuse#Test-Pass-1";
const signUp = (email: string, ip = "198.51.100.1") => register(h.ctx({ ip }), h.anonymous, { email, password: PASSWORD, acceptTerms: true });
const verify = (email: string, ip = "198.51.100.1") => verifyEmail(h.ctx({ ip }), h.lastLinkToken(email.toLowerCase())!);
const notes = (action: string) =>
  h.db
    .select()
    .from(auditLog)
    .where(eq(auditLog.action, action))
    .all()
    .map((a) => [a.result, a.note]);

describe("canonicalEmail / isDisposableEmail", () => {
  it("drops +tags everywhere and Gmail dots, keeps other dots", () => {
    expect(canonicalEmail(" Ab.C+news@Gmail.com ")).toBe("abc@gmail.com");
    expect(canonicalEmail("a.b.c@googlemail.com")).toBe("abc@gmail.com");
    expect(canonicalEmail("first.last+x@company.co.jp")).toBe("first.last@company.co.jp");
    expect(canonicalEmail("+only@example.com")).toBe("+only@example.com");
  });

  it("knows throwaway domains and their subdomains", () => {
    expect(isDisposableEmail("x@mailinator.com")).toBe(true);
    expect(isDisposableEmail("x@eu.yopmail.com")).toBe(true);
    expect(isDisposableEmail("x@gmail.com")).toBe(false);
  });
});

describe("registration rate limits", () => {
  it("per IP: the 6th attempt within an hour is refused with 429, a new hour is fine", async () => {
    for (let i = 1; i <= 5; i++) await signUp(`ip-${i}@test.local`, "203.0.113.9");
    await expect(signUp("ip-6@test.local", "203.0.113.9")).rejects.toMatchObject({ code: "rate_limited" });
    expect(h.db.select().from(users).where(eq(users.email, "ip-6@test.local")).get()).toBeUndefined();
    // Another IP is not affected; the same IP recovers after the window.
    await signUp("ip-7@test.local", "203.0.113.10");
    h.advance(60 * 60 * 1000);
    await signUp("ip-8@test.local", "203.0.113.9");
  });

  it("per mailbox: past 3 a day the same answer comes back but no mail is sent (aliases count together)", async () => {
    const victim = "victim@gmail.com";
    const aliases = ["victim@gmail.com", "vic.tim@gmail.com", "victim+1@gmail.com", "victim+2@gmail.com"];
    const results = [];
    for (const [i, email] of aliases.entries()) results.push(await signUp(email, `203.0.113.${20 + i}`));
    expect(results.every((r) => r.message === registrationReceivedMessage)).toBe(true);
    const mailed = aliases.filter((a) => h.mailTo(a).length > 0);
    expect(mailed).toEqual(aliases.slice(0, 3));
    expect(notes("account.register").filter(([r]) => r === "denied")).toEqual([["denied", "rate limited (mailbox)"]]);
    expect(h.mailTo(victim)).toHaveLength(1);
  });

  it("resending the verification mail is limited to 3 a day", async () => {
    await signUp("resend@test.local");
    const actor = h.as("resend@test.local");
    for (let i = 0; i < 3; i++) resendVerification(h.ctx(), actor);
    expect(() => resendVerification(h.ctx(), actor)).toThrow(expect.objectContaining({ code: "rate_limited" }));
    expect(h.mailTo("resend@test.local")).toHaveLength(4); // registration + 3 resends
  });
});

describe("password-reset request limits", () => {
  const ask = (email: string, ip = "198.51.100.1") => requestPasswordReset(h.ctx({ ip }), email);

  it("per IP: the 6th request within an hour is refused with 429", () => {
    for (let i = 1; i <= 5; i++) ask(`nobody-${i}@test.local`, "203.0.113.70");
    expect(() => ask("member_active@test.local", "203.0.113.70")).toThrow(expect.objectContaining({ code: "rate_limited" }));
    expect(h.mailTo("member_active@test.local")).toHaveLength(0);
    // Another IP still works.
    ask("member_active@test.local", "203.0.113.71");
    expect(h.mailTo("member_active@test.local")).toHaveLength(1);
  });

  it("per mailbox: past 3 a day the same answer comes back and no mail is sent (aliases count together)", () => {
    const answers = ["member_active@test.local", "member_active+a@test.local", "member_active@test.local", "MEMBER_ACTIVE@test.local"].map(
      (email, i) => ask(email, `203.0.113.${80 + i}`).message
    );
    expect(answers.every((m) => m === resetRequestedMessage)).toBe(true);
    expect(h.mailTo("member_active@test.local")).toHaveLength(2); // the +a alias has no account, but counts
    expect(notes("auth.rate_limited")).toEqual([["denied", "password reset request: rate limited (mailbox)"]]);
    h.advance(24 * 60 * 60 * 1000);
    ask("member_active@test.local", "203.0.113.90");
    expect(h.mailTo("member_active@test.local")).toHaveLength(3);
  });
});

describe("sign-up bonus abuse", () => {
  it("a +tag or Gmail-dot alias of an address that already got the bonus gets none", async () => {
    await signUp("farmer@gmail.com", "203.0.113.30");
    expect(verify("farmer@gmail.com", "203.0.113.30").bonusPoints).toBe(100);
    await signUp("farmer+2@gmail.com", "203.0.113.31");
    expect(verify("farmer+2@gmail.com", "203.0.113.31").bonusPoints).toBe(0);
    await signUp("far.mer@gmail.com", "203.0.113.32");
    expect(verify("far.mer@gmail.com", "203.0.113.32").bonusPoints).toBe(0);
    expect(notes("points.signup_bonus")).toEqual([
      ["success", "+100 points"],
      ["denied", "already claimed for this address"],
      ["denied", "already claimed for this address"],
    ]);
  });

  it("throwaway mailboxes are verified but get no bonus", async () => {
    await signUp("temp@mailinator.com");
    expect(verify("temp@mailinator.com").bonusPoints).toBe(0);
    expect(h.userRow("temp@mailinator.com").emailVerifiedAt).not.toBeNull();
    expect(notes("points.signup_bonus")).toEqual([["denied", "disposable email domain"]]);
  });

  it("at most 3 bonuses per IP per 24 hours", async () => {
    const ip = "203.0.113.40";
    for (let i = 1; i <= 4; i++) await signUp(`bonus-${i}@test.local`, `203.0.113.${50 + i}`);
    const credited = [1, 2, 3, 4].map((i) => verify(`bonus-${i}@test.local`, ip).bonusPoints);
    expect(credited).toEqual([100, 100, 100, 0]);
    // A day later the same IP may earn again.
    h.advance(24 * 60 * 60 * 1000 + 1);
    await signUp("bonus-5@test.local", "203.0.113.60");
    expect(verify("bonus-5@test.local", ip).bonusPoints).toBe(100);
  });
});

describe("registration bot checks", () => {
  const check = (honeypot: string, token: string, at = h.now) => checkRegistrationForm(h.config, at, { honeypot, token });

  it("a person who takes a few seconds passes", () => {
    const token = issueFormToken(h.config, h.now);
    expect(check("", token, new Date(h.now.getTime() + 5000))).toEqual({ ok: true });
  });

  it("a filled honeypot, a forged or missing stamp, a too-quick or day-old form are refused", () => {
    const token = issueFormToken(h.config, h.now);
    const later = new Date(h.now.getTime() + 5000);
    expect(check("http://spam.example", token, later)).toEqual({ ok: false, reason: "honeypot" });
    expect(check("", "", later)).toEqual({ ok: false, reason: "token" });
    const [issuedAt, sig] = token.split(".");
    expect(check("", `${Number(issuedAt) - 60_000}.${sig}`, later)).toEqual({ ok: false, reason: "token" });
    expect(check("", token, new Date(h.now.getTime() + 1000))).toEqual({ ok: false, reason: "too_fast" });
    expect(check("", token, new Date(h.now.getTime() + 25 * 60 * 60 * 1000))).toEqual({ ok: false, reason: "token" });
  });
});

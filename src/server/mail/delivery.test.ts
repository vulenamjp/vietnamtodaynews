import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { loadConfig } from "@/server/config";
import type { Db } from "@/server/db/client";
import { auditLog, emailOutbox } from "@/server/db/schema";
import { textToHtml } from "@/server/mail/brevo";
import { deliverOutbox } from "@/server/mail/delivery";
import { OutboxMailer, type OutgoingMail } from "@/server/mail/mailer";
import { closeDb, createTestDb } from "@/server/testing/test-db";

/** D-P3: delivery through Brevo (stubbed: no network in tests). */

const NOW = new Date("2026-12-01T03:00:00Z");
const config = loadConfig({
  MAIL_DRIVER: "brevo",
  BREVO_API_KEY: "xkeysib-test",
  MAIL_FROM_ADDRESS: "no-reply@vietnamtoday.co.jp",
  SUPPORT_EMAIL: "support@vietnamtoday.co.jp",
  MAIL_DAILY_LIMIT: "5",
});

type Call = { url: string; headers: Record<string, string>; body: Record<string, unknown> };
let db: Db;
let calls: Call[];

/** Stub Brevo: `respond(n)` answers the n-th call (0-based). */
const brevo =
  (respond: (n: number, body: Record<string, unknown>) => Response = () => Response.json({ messageId: "<m@relay>" }, { status: 201 })) =>
  async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    calls.push({ url, headers: init.headers as Record<string, string>, body });
    return respond(calls.length - 1, body);
  };

const queue = (mail: Partial<OutgoingMail> & { to: string }, at = NOW) =>
  new OutboxMailer(db, () => at, { deliver: true }).send({ subject: "件名", text: "本文 https://news.example.jp/a?token=x", ...mail });
const rows = () => db.select().from(emailOutbox).all();
const run = (fetch = brevo(), now = NOW) => deliverOutbox({ db, now, config, fetch });
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60 * 1000);

beforeEach(() => {
  db = createTestDb();
  calls = [];
});
afterEach(() => closeDb(db));

describe("Brevo request", () => {
  it("posts sender, recipient, subject, text + HTML, reply-to and headers with the api-key header", async () => {
    queue({ to: "reader@gmail.com", headers: { "List-Unsubscribe": "<https://x/u>" } });
    expect(await run()).toBe(1);
    expect(calls[0].url).toBe("https://api.brevo.com/v3/smtp/email");
    expect(calls[0].headers["api-key"]).toBe("xkeysib-test");
    expect(calls[0].body).toEqual({
      sender: { email: "no-reply@vietnamtoday.co.jp", name: "Vietnam Today News" },
      to: [{ email: "reader@gmail.com" }],
      subject: "件名",
      textContent: "本文 https://news.example.jp/a?token=x",
      htmlContent: textToHtml("本文 https://news.example.jp/a?token=x"),
      replyTo: { email: "support@vietnamtoday.co.jp" },
      headers: { "List-Unsubscribe": "<https://x/u>" },
    });
    expect(rows()[0]).toMatchObject({ status: "sent", sentAt: NOW, providerMessageId: "<m@relay>", attempts: 1 });
  });

  it("HTML keeps the text, escapes markup and makes links clickable", () => {
    expect(textToHtml("a<b> & https://x.jp/p?q=1&r=2\n次")).toContain('a&lt;b&gt; &amp; <a href="https://x.jp/p?q=1&amp;r=2">https://x.jp/p?q=1&amp;r=2</a>\n次');
  });
});

describe("delivery job", () => {
  it("does nothing with the outbox driver; dev rows are never sent", async () => {
    new OutboxMailer(db, () => NOW).send({ to: "reader@gmail.com", subject: "s", text: "t" });
    expect(rows()[0].status).toBe("dev");
    expect(await deliverOutbox({ db, now: NOW, config: loadConfig({}), fetch: brevo() })).toBe(0);
    expect(await run()).toBe(0);
    expect(calls).toHaveLength(0);
  });

  it("sends transactional mail first, then notifications, then the digest", async () => {
    queue({ to: "d@gmail.com", category: "digest" });
    queue({ to: "n@gmail.com", category: "notification" });
    queue({ to: "t@gmail.com" });
    await run();
    expect(calls.map((c) => (c.body.to as { email: string }[])[0].email)).toEqual(["t@gmail.com", "n@gmail.com", "d@gmail.com"]);
  });

  it("stays within MAIL_DAILY_LIMIT per rolling 24 hours; sign-up mail waits for the next window, a stale digest is dropped", async () => {
    for (let i = 0; i < 4; i++) queue({ to: `d${i}@gmail.com`, category: "digest" });
    queue({ to: "t1@gmail.com" });
    expect(await run()).toBe(5);
    queue({ to: "t2@gmail.com" });
    queue({ to: "d9@gmail.com", category: "digest" });
    expect(await run(brevo(), later(60))).toBe(0); // limit 5 reached
    // A day later the waiting sign-up mail goes out; the digest has passed its 20 hours and is dropped.
    expect(await run(brevo(), later(24 * 60 + 1))).toBe(1);
    expect((calls.at(-1)!.body.to as { email: string }[])[0].email).toBe("t2@gmail.com");
    expect(rows().find((r) => r.to === "d9@gmail.com")?.status).toBe("skipped");
  });

  it("never sends to reserved test domains; drops digests older than 20 hours", async () => {
    queue({ to: "member_free@test.local" });
    queue({ to: "deleted-1@deleted.invalid" });
    queue({ to: "old@gmail.com", category: "digest" }, NOW);
    expect(await run(brevo(), later(20 * 60 + 1))).toBe(0);
    expect(calls).toHaveLength(0);
    expect(rows().map((r) => [r.status, r.lastError])).toEqual([
      ["skipped", "reserved test domain"],
      ["skipped", "reserved test domain"],
      ["skipped", "digest older than 20 hours"],
    ]);
  });

  it("retries temporary errors with back-off, then fails and audits after 6 attempts", async () => {
    queue({ to: "reader@gmail.com" });
    const busy = brevo(() => new Response("", { status: 503 }));
    let t = 0;
    for (let attempt = 1; attempt <= 5; attempt++) {
      await run(busy, later(t));
      const row = rows()[0];
      expect(row).toMatchObject({ status: "pending", attempts: attempt });
      // Not retried before its time.
      expect(await run(busy, later(t + 2 ** (attempt - 1) - 0.5))).toBe(0);
      expect(rows()[0].attempts).toBe(attempt);
      t += 2 ** (attempt - 1);
    }
    await run(busy, later(t));
    expect(rows()[0]).toMatchObject({ status: "failed", attempts: 6, lastError: "HTTP 503" });
    expect(db.select().from(auditLog).where(eq(auditLog.action, "system.mail_failed")).all()).toHaveLength(1);
  });

  it("out of Brevo credits (400 not_enough_credits) is retried, not dropped", async () => {
    queue({ to: "reader@gmail.com" });
    await run(brevo(() => Response.json({ code: "not_enough_credits", message: "quota" }, { status: 400 })));
    expect(rows()[0]).toMatchObject({ status: "pending", attempts: 1 });
  });

  it("a rejected address fails at once with the reason; the next mail still goes", async () => {
    queue({ to: "bad@gmail.com" });
    queue({ to: "good@gmail.com" });
    await run(brevo((n) => (n === 0 ? Response.json({ code: "invalid_parameter", message: "email is not valid" }, { status: 400 }) : Response.json({ messageId: "<ok>" }, { status: 201 }))));
    expect(rows().map((r) => [r.status, r.lastError])).toEqual([
      ["failed", "HTTP 400 invalid_parameter: email is not valid"],
      ["sent", null],
    ]);
  });

  it("a refused key stops the run, keeps the mail, and pauses 15 minutes (one audit, not one per tick)", async () => {
    queue({ to: "a@gmail.com" });
    queue({ to: "b@gmail.com" });
    const refused = brevo(() => Response.json({ code: "unauthorized", message: "Key not found" }, { status: 401 }));
    await expect(run(refused)).rejects.toThrow(/paused for 15 minutes/);
    expect(calls).toHaveLength(1);
    expect(rows().map((r) => r.status)).toEqual(["pending", "pending"]);
    expect(await run(refused, later(14))).toBe(0);
    expect(calls).toHaveLength(1);
    expect(await run(brevo(), later(15))).toBe(2);
  });

  it("a claim left by a crashed run is released after 10 minutes", async () => {
    queue({ to: "a@gmail.com" });
    db.update(emailOutbox).set({ status: "sending", nextAttemptAt: later(10) }).run();
    expect(await run(brevo(), later(5))).toBe(0);
    expect(await run(brevo(), later(10))).toBe(1);
  });

  it("deletes sent, failed and skipped rows after MAIL_OUTBOX_RETENTION_DAYS (7)", async () => {
    queue({ to: "a@gmail.com" });
    queue({ to: "x@test.local" });
    await run();
    queue({ to: "fresh@gmail.com" }, later(7 * 24 * 60));
    await run(brevo(), later(7 * 24 * 60 + 1));
    expect(rows().map((r) => r.to)).toEqual(["fresh@gmail.com"]);
  });
});

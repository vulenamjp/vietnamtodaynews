import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { deleteOwnAccount } from "@/server/accounts/self-service";
import { setUnlockWindow } from "@/server/articles/publishing";
import { digestDeliveries, digestSubscriptions, emailOutbox, users } from "@/server/db/schema";
import { isSubscribed, sendDailyDigest, setDigestSubscription, unsubscribeUrl, unsubscribeWithSignature } from "@/server/digest/digest";
import { OutboxMailer } from "@/server/mail/mailer";
import { articleRow, makeArticle } from "@/server/testing/article-fixtures";
import { createHarness, DAY, MINUTE, type Harness } from "@/server/testing/test-context";

let h: Harness;
beforeEach(async () => {
  // 2026-11-30 06:00 JST — one hour before the send time.
  h = await createHarness({ now: new Date("2026-11-29T21:00:00Z") });
});
afterEach(() => h.close());

const HOUR = 60 * MINUTE;
const MEMBER = "member_active@test.local";
const MARKER = "DIGEST-LOCKED-MARKER";
const run = () => sendDailyDigest({ db: h.db, now: h.now, config: h.config, mailer: new OutboxMailer(h.db, () => h.now) });
const digests = (to: string) => h.mailTo(to).filter((m) => m.subject.includes("朝のブリーフィング"));
const subscribe = (email: string) => setDigestSubscription(h.ctx(), h.as(email), true);

async function publishHoursAgo(slug: string, hours: number, status: "published" | "unpublished" = "published") {
  h.advance(-hours * HOUR);
  const id = await makeArticle(h, "reporter1@test.local", slug, status, { body: `<p>${"本文。".repeat(30)}</p><p>${MARKER}</p>` });
  h.advance(hours * HOUR);
  return id;
}

describe("US-67 daily news digest", () => {
  it("AC-67.01 verified members subscribe and unsubscribe; unverified are refused", async () => {
    subscribe(MEMBER);
    expect(isSubscribed(h.db, h.userRow(MEMBER).id)).toBe(true);
    setDigestSubscription(h.ctx(), h.as(MEMBER), false);
    expect(isSubscribed(h.db, h.userRow(MEMBER).id)).toBe(false);

    h.db.update(users).set({ emailVerifiedAt: null }).where(eq(users.id, h.userRow("member_free@test.local").id)).run();
    expect(() => subscribe("member_free@test.local")).toThrow(expect.objectContaining({ reason: "email_not_verified" }));
    expect(() => setDigestSubscription(h.ctx(), h.anonymous, true)).toThrow(expect.objectContaining({ code: "unauthenticated" }));
  });

  it("AC-67.02 one digest per subscriber per day, at or after 07:00 JST", async () => {
    subscribe(MEMBER);
    subscribe("reviewer1@test.local");
    await publishHoursAgo("news-one", 2);
    expect(await run()).toBe(0); // 06:00: too early
    h.advance(HOUR); // 07:00
    expect(await run()).toBe(2);
    h.advance(10 * MINUTE);
    expect(await run()).toBe(0);
    expect(digests(MEMBER)).toHaveLength(1);
    // The next morning brings a new one (if something was published).
    h.advance(DAY);
    await publishHoursAgo("news-two", 1);
    expect(await run()).toBe(2);
    expect(digests(MEMBER)).toHaveLength(2);
  });

  it("AC-67.03 lists articles of the last 24 h: title, sapo and link only", async () => {
    subscribe(MEMBER);
    const ids = [];
    for (let i = 0; i < 5; i++) ids.push(await publishHoursAgo(`fresh-${i}`, i + 1));
    await publishHoursAgo("old-news", 30);
    await publishHoursAgo("pulled-news", 2, "unpublished");
    const unlocked = await publishHoursAgo("free-for-a-day", 3);
    setUnlockWindow(h.ctx(), h.as("admin1@test.local"), unlocked, { duration: "24h", startsAt: h.now });
    h.advance(HOUR);
    await run();

    const [mail] = digests(MEMBER);
    expect(mail.subject).toContain("11月30日");
    expect(mail.subject).toContain("6本");
    for (const id of [...ids, unlocked]) expect(mail.text).toContain(`/articles/${articleRow(h, id).slug}`);
    expect(mail.text).not.toContain("old-news");
    expect(mail.text).not.toContain("pulled-news");
    expect(mail.text).not.toContain(MARKER);
    expect(mail.text).not.toContain("本文。");
  });

  it("AC-67.04 the signed link unsubscribes without signing in; List-Unsubscribe headers are set", async () => {
    subscribe(MEMBER);
    await publishHoursAgo("news-one", 2);
    h.advance(HOUR);
    await run();
    const mail = h.db.select().from(emailOutbox).where(eq(emailOutbox.to, MEMBER)).all().at(-1)!;
    const headers = JSON.parse(mail.headers!);
    expect(headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(headers["List-Unsubscribe"]).toMatch(/^<http:\/\/localhost:3000\/api\/digest\/unsubscribe\?u=.+&s=.+>$/);

    const link = new URL(mail.text.match(/http:\/\/localhost:3000\/digest\/unsubscribe\S+/)![0]);
    const id = h.userRow(MEMBER).id;
    expect(unsubscribeWithSignature(h.ctx(), id, "forged")).toBe(false);
    expect(unsubscribeWithSignature(h.ctx(), "someone-else", link.searchParams.get("s")!)).toBe(false);
    expect(isSubscribed(h.db, id)).toBe(true);
    expect(unsubscribeWithSignature(h.ctx(), link.searchParams.get("u")!, link.searchParams.get("s")!)).toBe(true);
    expect(isSubscribed(h.db, id)).toBe(false);

    h.advance(DAY);
    await publishHoursAgo("news-two", 1);
    await run();
    expect(digests(MEMBER)).toHaveLength(1);
    expect(unsubscribeUrl(h.config, id)).toBe(link.toString());
  });

  it("AC-67.05 nothing is sent when nothing was published", async () => {
    subscribe(MEMBER);
    await publishHoursAgo("too-old", 25);
    h.advance(HOUR);
    expect(await run()).toBe(0);
    expect(digests(MEMBER)).toHaveLength(0);
  });

  it("AC-67.06 locked, deleted and unverified subscribers receive nothing", async () => {
    for (const email of [MEMBER, "member_free@test.local", "member_expired@test.local", "member_cancelled@test.local"]) subscribe(email);
    h.db.update(users).set({ status: "locked" }).where(eq(users.id, h.userRow(MEMBER).id)).run();
    h.db.update(users).set({ emailVerifiedAt: null }).where(eq(users.id, h.userRow("member_free@test.local").id)).run();
    await deleteOwnAccount(h.ctx(), h.as("member_expired@test.local"), { password: "Member#Expired-Test", confirmed: true });
    await publishHoursAgo("news-one", 2);
    h.advance(HOUR);
    expect(await run()).toBe(1);
    expect(digests("member_cancelled@test.local")).toHaveLength(1);
    expect(h.db.select().from(digestDeliveries).all()).toHaveLength(1);
    // AC-64.05: deletion removed the subscription.
    expect(h.db.select().from(digestSubscriptions).where(eq(digestSubscriptions.userId, h.userRow("member_expired@test.local").id)).get()).toBeUndefined();
  });
});

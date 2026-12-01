import "server-only";

import { and, asc, count, eq, gt, inArray, isNull, lt, lte, or, sql } from "drizzle-orm";

import { recordAudit } from "@/server/audit/audit-log";
import type { AppConfig } from "@/server/config";
import type { Db } from "@/server/db/client";
import { emailOutbox, jobState } from "@/server/db/schema";
import { sendViaBrevo, type BrevoOptions } from "@/server/mail/brevo";

/**
 * The "mail-delivery" job (D-P3, Brevo). Sends "pending" rows of
 * email_outbox:
 *
 * - transactional mail (verification, password reset, …) first, then plan
 *   notifications, then the digest;
 * - at most MAIL_DAILY_LIMIT per rolling 24 hours (Brevo free plan: 300/day),
 *   so a large digest can never use up the quota that sign-ups need;
 * - never to reserved test domains (.test, .example, .invalid, .localhost, .local);
 * - a digest not sent within 20 hours is dropped rather than sent a day late;
 * - temporary errors are retried with back-off (1, 2, 4 … 60 min, 6 attempts);
 *   a rejected address fails at once; a refused API key pauses sending for
 *   15 minutes, so the runner audits it once rather than on every tick.
 *
 * Rows are claimed ("sending") before the API call, so two instances never
 * send the same mail; a claim left behind by a crash is released after 10 minutes.
 */

const BATCH = 50;
const MAX_ATTEMPTS = 6;
const CLAIM_MS = 10 * 60 * 1000;
const AUTH_PAUSE_MS = 15 * 60 * 1000;
const DIGEST_MAX_AGE_MS = 20 * 60 * 60 * 1000;
const PAUSE_STATE = "mail-delivery-auth-pause";

export const UNDELIVERABLE_DOMAIN = /\.(test|example|invalid|localhost|local)$/i;

type Fetch = BrevoOptions["fetch"];

export async function deliverOutbox(ctx: { db: Db; now: Date; config: AppConfig; fetch?: Fetch }): Promise<number> {
  const { db, now, config } = ctx;
  if (config.mail.driver !== "brevo") return 0;

  housekeeping(db, now, config);

  const pause = db.select().from(jobState).where(eq(jobState.name, PAUSE_STATE)).get();
  if (pause && now.getTime() - pause.lastAttemptAt.getTime() < AUTH_PAUSE_MS) return 0;

  const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const [{ sentToday }] = db
    .select({ sentToday: count() })
    .from(emailOutbox)
    .where(and(eq(emailOutbox.status, "sent"), gt(emailOutbox.sentAt, dayAgo)))
    .all();
  const budget = Math.min(BATCH, config.mail.dailyLimit - sentToday);
  if (budget <= 0) return 0;

  const due = db
    .select({ id: emailOutbox.id })
    .from(emailOutbox)
    .where(and(eq(emailOutbox.status, "pending"), or(isNull(emailOutbox.nextAttemptAt), lte(emailOutbox.nextAttemptAt, now))))
    .orderBy(sql`CASE ${emailOutbox.category} WHEN 'transactional' THEN 0 WHEN 'notification' THEN 1 ELSE 2 END`, asc(emailOutbox.id))
    .limit(budget)
    .all();

  const options: BrevoOptions = {
    apiKey: config.mail.brevoApiKey!,
    baseUrl: config.mail.brevoApiBaseUrl,
    from: { email: config.mail.fromAddress!, name: config.mail.fromName },
    replyTo: config.supportEmail,
    fetch: ctx.fetch,
  };

  let sent = 0;
  for (const { id } of due) {
    // Claim: only one sender gets the row.
    const [row] = db
      .update(emailOutbox)
      .set({ status: "sending", nextAttemptAt: new Date(now.getTime() + CLAIM_MS) })
      .where(and(eq(emailOutbox.id, id), eq(emailOutbox.status, "pending")))
      .returning()
      .all();
    if (!row) continue;

    const result = await sendViaBrevo({ to: row.to, subject: row.subject, text: row.text, headers: row.headers ? JSON.parse(row.headers) : undefined }, options);
    const attempts = row.attempts + 1;

    if (result.kind === "sent") {
      db.update(emailOutbox)
        .set({ status: "sent", sentAt: now, attempts, providerMessageId: result.messageId, lastError: null, nextAttemptAt: null })
        .where(eq(emailOutbox.id, id))
        .run();
      sent++;
      continue;
    }
    if (result.kind === "auth") {
      // Put the mail back untouched and stop: every other mail would be refused too.
      db.update(emailOutbox).set({ status: "pending", nextAttemptAt: null, lastError: result.error }).where(eq(emailOutbox.id, id)).run();
      db.insert(jobState)
        .values({ name: PAUSE_STATE, lastAttemptAt: now, lastError: result.error })
        .onConflictDoUpdate({ target: jobState.name, set: { lastAttemptAt: now, lastError: result.error } })
        .run();
      throw new Error(`Brevo refused the API key or account (${result.error}); sending paused for 15 minutes`);
    }
    if (result.kind === "retry" && attempts < MAX_ATTEMPTS) {
      const backoffMinutes = Math.min(2 ** (attempts - 1), 60);
      db.update(emailOutbox)
        .set({ status: "pending", attempts, lastError: result.error, nextAttemptAt: new Date(now.getTime() + backoffMinutes * 60 * 1000) })
        .where(eq(emailOutbox.id, id))
        .run();
      continue;
    }
    // Rejected, or out of retries.
    db.update(emailOutbox).set({ status: "failed", attempts, lastError: result.error, nextAttemptAt: null }).where(eq(emailOutbox.id, id)).run();
    recordAudit(db, {
      actor: { kind: "system", job: "mail-delivery" },
      action: "system.mail_failed",
      target: { type: "mail", id: String(id), label: row.to },
      result: "denied",
      note: `${row.subject.slice(0, 60)}: ${result.error}`.slice(0, 500),
      at: now,
    });
  }
  return sent;
}

function housekeeping(db: Db, now: Date, config: AppConfig) {
  // A claim left behind by a crashed run goes back to the queue.
  db.update(emailOutbox)
    .set({ status: "pending" })
    .where(and(eq(emailOutbox.status, "sending"), lte(emailOutbox.nextAttemptAt, now)))
    .run();

  const pending = db.select({ id: emailOutbox.id, to: emailOutbox.to, category: emailOutbox.category, createdAt: emailOutbox.createdAt }).from(emailOutbox).where(eq(emailOutbox.status, "pending")).all();
  const skip = (ids: number[], reason: string) =>
    ids.length && db.update(emailOutbox).set({ status: "skipped", lastError: reason }).where(inArray(emailOutbox.id, ids)).run();
  skip(pending.filter((m) => UNDELIVERABLE_DOMAIN.test(m.to.split("@")[1] ?? "")).map((m) => m.id), "reserved test domain");
  skip(
    pending.filter((m) => m.category === "digest" && now.getTime() - m.createdAt.getTime() > DIGEST_MAX_AGE_MS).map((m) => m.id),
    "digest older than 20 hours"
  );

  // Delivered and dead mail contains links with tokens: keep it only for MAIL_OUTBOX_RETENTION_DAYS.
  const cutoff = new Date(now.getTime() - config.mail.retentionDays * 24 * 60 * 60 * 1000);
  db.delete(emailOutbox)
    .where(and(inArray(emailOutbox.status, ["sent", "failed", "skipped"]), lt(emailOutbox.createdAt, cutoff)))
    .run();
}

import "server-only";

import { runScheduledPublishing } from "@/server/articles/publishing";
import { purgeDeletedArticles } from "@/server/articles/purge";
import { recordAudit } from "@/server/audit/audit-log";
import { getConfig } from "@/server/config";
import { getDb } from "@/server/db/client";
import type { Db } from "@/server/db/client";
import { deliverOutbox } from "@/server/mail/delivery";
import { createMailer } from "@/server/mail/mailer";
import { sendPlanNotifications } from "@/server/plans/notifications";
import { sendDailyDigest } from "@/server/digest/digest";
import { refreshExchangeRates } from "@/server/fx/exchange-rates";
import { expirePlans } from "@/server/plans/plans";
import { processIndexQueue } from "@/server/search/index-events";
import { getContentStore, getMediaStore } from "@/server/storage";

/**
 * Minimal in-process job runner (plan D-A7). Jobs are idempotent, so running
 * them again — after a restart or on two instances — is harmless. The
 * access ranking and unlock windows need no job: both are evaluated against
 * the clock on every request.
 */
export type Job = { name: string; run: (ctx: { db: Db; now: Date }) => number | Promise<number> };

export const jobs: Job[] = [
  // First, so scheduled articles go live as close to their time as possible (AC-36.05).
  { name: "scheduled-publish", run: (ctx) => runScheduledPublishing(ctx) },
  // After scheduled publishing, so those articles are indexed in the same tick.
  { name: "search-index", run: (ctx) => processIndexQueue({ db: ctx.db, contentStore: getContentStore() }) },
  { name: "plan-expiry", run: (ctx) => expirePlans(ctx) },
  // Mail goes through the outbox until a provider is chosen (D-P3).
  { name: "daily-digest", run: (ctx) => sendDailyDigest({ ...ctx, mailer: createMailer(ctx.db, () => ctx.now), config: getConfig() }) },
  { name: "plan-notifications", run: (ctx) => sendPlanNotifications({ ...ctx, mailer: createMailer(ctx.db, () => ctx.now), config: getConfig() }) },
  // Self-throttled to FX_REFRESH_MINUTES; pages read the stored rates (US-69).
  { name: "exchange-rates", run: (ctx) => refreshExchangeRates({ ...ctx, config: getConfig() }) },
  // Last, so mail queued by the jobs above (digest, plan notices) goes out in the same tick (D-P3).
  { name: "mail-delivery", run: (ctx) => deliverOutbox({ ...ctx, config: getConfig() }) },
  {
    name: "article-purge",
    run: (ctx) => purgeDeletedArticles({ ...ctx, contentStore: getContentStore(), mediaStore: getMediaStore() }),
  },
];

export async function runJobsOnce(db: Db = getDb(), now: Date = new Date()) {
  const results: Record<string, number | string> = {};
  for (const job of jobs) {
    try {
      results[job.name] = await job.run({ db, now });
    } catch (error) {
      results[job.name] = `failed: ${error instanceof Error ? error.message : String(error)}`;
      recordAudit(db, {
        actor: { kind: "system", job: job.name },
        action: "system.job_failed",
        target: { type: "job", id: job.name },
        result: "denied",
        note: String(results[job.name]).slice(0, 500),
        at: now,
      });
    }
  }
  return results;
}

/** Half the allowed publish delay, so a due schedule is picked up well within it (default 30 s). */
const intervalMs = () => Math.max(5, Math.floor(getConfig().publishing.scheduledMaxDelaySeconds / 2)) * 1000;
const state = globalThis as unknown as { __vtnJobTimer?: NodeJS.Timeout; __vtnJobBusy?: boolean };

/** Starts the ticker once per process (survives dev hot reloads). Ticks never overlap. */
export function startJobRunner() {
  if (state.__vtnJobTimer) return;
  const tick = async () => {
    if (state.__vtnJobBusy) return;
    state.__vtnJobBusy = true;
    try {
      await runJobsOnce();
    } catch (error) {
      console.error("[jobs] tick failed", error);
    } finally {
      state.__vtnJobBusy = false;
    }
  };
  void tick();
  state.__vtnJobTimer = setInterval(() => void tick(), intervalMs());
  state.__vtnJobTimer.unref?.();
}

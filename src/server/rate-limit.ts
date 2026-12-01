import "server-only";

import { eq, sql } from "drizzle-orm";

import type { Db } from "@/server/db/client";
import { loginThrottle } from "@/server/db/schema";

/**
 * Fixed-window counter shared by every per-key limit (public API per IP,
 * comments per account). Stored in the `login_throttle` table, which the
 * sign-in throttle also uses; keys carry a prefix so they never collide.
 */
export type RateLimitResult = { allowed: true } | { allowed: false; retryAfterSeconds: number };

export function hitRateLimit(db: Db, key: string, limit: number, windowMs: number, now: Date): RateLimitResult {
  return db.transaction((tx) => {
    const row = tx.select().from(loginThrottle).where(eq(loginThrottle.key, key)).get();
    if (!row || now.getTime() - row.windowStart.getTime() >= windowMs) {
      tx.insert(loginThrottle)
        .values({ key, windowStart: now, failures: 1 })
        .onConflictDoUpdate({ target: loginThrottle.key, set: { windowStart: now, failures: 1 } })
        .run();
      return { allowed: true };
    }
    if (row.failures >= limit) {
      const retryAfterSeconds = Math.max(1, Math.ceil((row.windowStart.getTime() + windowMs - now.getTime()) / 1000));
      return { allowed: false, retryAfterSeconds };
    }
    tx.update(loginThrottle).set({ failures: sql`${loginThrottle.failures} + 1` }).where(eq(loginThrottle.key, key)).run();
    return { allowed: true };
  });
}

/** Counts without recording (e.g. to check before an expensive step). */
export function peekRateLimit(db: Db, key: string, limit: number, windowMs: number, now: Date): boolean {
  const row = db.select().from(loginThrottle).where(eq(loginThrottle.key, key)).get();
  return !row || now.getTime() - row.windowStart.getTime() >= windowMs || row.failures < limit;
}

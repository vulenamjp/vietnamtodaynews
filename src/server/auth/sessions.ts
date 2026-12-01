import "server-only";

import { and, eq, gt, isNull, ne } from "drizzle-orm";

import { hashToken, newToken } from "@/server/auth/tokens";
import type { ServiceContext } from "@/server/context";
import type { Db } from "@/server/db/client";
import { sessions, users, type Session, type User } from "@/server/db/schema";

/**
 * Database sessions (US-01, US-02, US-17). Validity is decided on the server
 * for every request: invalidation takes effect immediately, whatever cookie
 * the browser still holds (AC-02.02, AC-17.01).
 */

export type IssuedSession = { token: string; sessionId: string; expiresAt: Date; remember: boolean };

export function createSession(ctx: ServiceContext, userId: string, remember: boolean): IssuedSession {
  const token = newToken();
  const sessionId = hashToken(token);
  const lifetimeMs = remember
    ? ctx.config.auth.rememberMeDays * 24 * 60 * 60 * 1000
    : ctx.config.auth.sessionHours * 60 * 60 * 1000;
  const expiresAt = new Date(ctx.now.getTime() + lifetimeMs);

  ctx.db
    .insert(sessions)
    .values({
      id: sessionId,
      userId,
      remember,
      createdAt: ctx.now,
      expiresAt,
      lastSeenAt: ctx.now,
      ip: ctx.ip ?? null,
      userAgent: ctx.userAgent?.slice(0, 300) ?? null,
    })
    .run();

  return { token, sessionId, expiresAt, remember };
}

const LAST_SEEN_RESOLUTION_MS = 5 * 60 * 1000;

/**
 * Resolves a cookie token to a live session and its *current* user row.
 * Returns null for unknown, expired or invalidated sessions, and for users
 * that are locked or deleted.
 */
export function resolveSession(db: Db, token: string | undefined, now: Date): { session: Session; user: User } | null {
  if (!token) return null;
  const row = db
    .select({ session: sessions, user: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, hashToken(token)), isNull(sessions.invalidatedAt), gt(sessions.expiresAt, now)))
    .get();

  if (!row || row.user.deletedAt || row.user.status !== "active") return null;

  if (!row.session.lastSeenAt || now.getTime() - row.session.lastSeenAt.getTime() > LAST_SEEN_RESOLUTION_MS) {
    db.update(sessions).set({ lastSeenAt: now }).where(eq(sessions.id, row.session.id)).run();
  }
  return row;
}

export function invalidateSession(db: Pick<Db, "update">, sessionId: string, now: Date) {
  db.update(sessions)
    .set({ invalidatedAt: now })
    .where(and(eq(sessions.id, sessionId), isNull(sessions.invalidatedAt)))
    .run();
}

/** Ends every session of a user, optionally keeping the caller's own (AC-04.09). */
export function invalidateUserSessions(
  db: Pick<Db, "update">,
  userId: string,
  now: Date,
  options: { exceptSessionId?: string | null } = {}
) {
  const conditions = [eq(sessions.userId, userId), isNull(sessions.invalidatedAt)];
  if (options.exceptSessionId) conditions.push(ne(sessions.id, options.exceptSessionId));
  db.update(sessions)
    .set({ invalidatedAt: now })
    .where(and(...conditions))
    .run();
}

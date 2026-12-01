import "server-only";

import { randomUUID } from "node:crypto";

import { and, eq, isNull } from "drizzle-orm";

import { hashToken, newToken } from "@/server/auth/tokens";
import type { ServiceContext } from "@/server/context";
import { emailTokens, users, type EmailTokenPurpose, type User } from "@/server/db/schema";
import { AppError } from "@/server/errors";

/**
 * Single-use email links. Issuing a new link of a purpose supersedes the
 * older unused ones (AC-04.06); a link works once (AC-04.05) and only before
 * it expires (AC-04.03/04).
 */
export function issueEmailLink(
  ctx: ServiceContext,
  userId: string,
  purpose: EmailTokenPurpose,
  ttlMs: number,
  path: string,
  payload?: string
): { url: string; expiresAt: Date } {
  const token = newToken();
  const expiresAt = new Date(ctx.now.getTime() + ttlMs);

  ctx.db.transaction((tx) => {
    tx.update(emailTokens)
      .set({ supersededAt: ctx.now })
      .where(
        and(
          eq(emailTokens.userId, userId),
          eq(emailTokens.purpose, purpose),
          isNull(emailTokens.usedAt),
          isNull(emailTokens.supersededAt)
        )
      )
      .run();
    tx.insert(emailTokens)
      .values({ id: randomUUID(), userId, purpose, tokenHash: hashToken(token), payload: payload ?? null, createdAt: ctx.now, expiresAt })
      .run();
  });

  const url = new URL(path, ctx.config.appBaseUrl);
  url.searchParams.set("token", token);
  return { url: url.toString(), expiresAt };
}

export const invalidLinkMessage = "このリンクは無効か、有効期限が切れています。お手数ですが、もう一度お手続きください。";

/**
 * Validates and consumes a link inside the caller's transaction work.
 * `apply` runs only when the link is valid; the link is marked used together
 * with the change it authorises.
 */
export function consumeEmailLink<T>(
  ctx: ServiceContext,
  token: string,
  purpose: EmailTokenPurpose,
  apply: (tx: Parameters<Parameters<ServiceContext["db"]["transaction"]>[0]>[0], user: User, payload: string | null) => T
): T {
  if (!token) throw new AppError("validation", invalidLinkMessage, "invalid_link");
  return ctx.db.transaction((tx) => {
    const row = tx
      .select({ link: emailTokens, user: users })
      .from(emailTokens)
      .innerJoin(users, eq(users.id, emailTokens.userId))
      .where(and(eq(emailTokens.tokenHash, hashToken(token)), eq(emailTokens.purpose, purpose)))
      .get();

    if (
      !row ||
      row.link.usedAt ||
      row.link.supersededAt ||
      row.link.expiresAt <= ctx.now ||
      row.user.deletedAt
    ) {
      throw new AppError("validation", invalidLinkMessage, "invalid_link");
    }

    const claimed = tx
      .update(emailTokens)
      .set({ usedAt: ctx.now })
      .where(and(eq(emailTokens.id, row.link.id), isNull(emailTokens.usedAt)))
      .returning({ id: emailTokens.id })
      .all();
    if (claimed.length !== 1) throw new AppError("validation", invalidLinkMessage, "invalid_link");

    return apply(tx, row.user, row.link.payload);
  });
}

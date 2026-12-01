import "server-only";

import { recordPermissionDenied, type AuditActor } from "@/server/audit/audit-log";
import type { ServiceContext } from "@/server/context";
import type { Role, User } from "@/server/db/schema";
import { AppError } from "@/server/errors";

/**
 * Who is calling a service. The user row is always loaded fresh from the DB
 * for the current request, so role and status are never taken from a token.
 */
export type Actor = { kind: "anonymous" } | { kind: "user"; user: User; sessionId: string | null };
export type UserActor = Extract<Actor, { kind: "user" }>;

export const anonymous: Actor = { kind: "anonymous" };

export type AuditTarget = { type: string; id?: string | null; label?: string | null };

export function toAuditActor(actor: Actor): AuditActor {
  return actor.kind === "user"
    ? { kind: "user", id: actor.user.id, label: actor.user.email }
    : { kind: "anonymous" };
}

/** Records the denial (AC-14.07) and throws 403 — or 401 for anonymous callers. */
export function deny(
  ctx: ServiceContext,
  actor: Actor,
  attemptedAction: string,
  target: AuditTarget,
  message = "この操作を行う権限がありません。"
): never {
  recordPermissionDenied(ctx.db, { actor: toAuditActor(actor), attemptedAction, target, ip: ctx.ip, at: ctx.now });
  if (actor.kind === "anonymous") throw new AppError("unauthenticated", "ログインが必要です。");
  throw new AppError("forbidden", message);
}

/** Requires a signed-in user who is not blocked by a pending forced password change (AC-15.08). */
export function requireUser(
  ctx: ServiceContext,
  actor: Actor,
  attemptedAction: string,
  target: AuditTarget,
  options: { allowPasswordChangeRequired?: boolean } = {}
): UserActor {
  if (actor.kind === "anonymous") deny(ctx, actor, attemptedAction, target);
  if (actor.user.mustChangePassword && !options.allowPasswordChangeRequired) {
    throw new AppError("password_change_required", "続行する前にパスワードを変更してください。");
  }
  return actor;
}

export function requireRoles(
  ctx: ServiceContext,
  actor: Actor,
  roles: readonly Role[],
  attemptedAction: string,
  target: AuditTarget
): UserActor {
  const user = requireUser(ctx, actor, attemptedAction, target);
  if (!roles.includes(user.user.role)) deny(ctx, actor, attemptedAction, target);
  return user;
}

export const accountAdminRoles = ["system-admin", "admin"] as const satisfies readonly Role[];

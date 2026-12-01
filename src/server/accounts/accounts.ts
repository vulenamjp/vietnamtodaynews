import "server-only";

import { randomUUID } from "node:crypto";

import { and, asc, count, eq, isNull, sql, type SQL } from "drizzle-orm";
import { z } from "zod";

import { moveArticlesOfDeletedAccount } from "@/server/accounts/editorial-effects";
import {
  assignableRoles,
  canManageAccount,
  permittedOps,
  removesLastSystemAdmin,
  type AccountOp,
} from "@/server/accounts/permissions";
import { recordAudit, recordPermissionDenied, type AuditAction } from "@/server/audit/audit-log";
import { accountAdminRoles, deny, requireRoles, requireUser, toAuditActor, type Actor, type UserActor } from "@/server/auth/actor";
import { normaliseEmail } from "@/server/auth/login";
import { hashPassword } from "@/server/auth/password";
import { sendResetLink } from "@/server/auth/password-flows";
import { invalidateUserSessions } from "@/server/auth/sessions";
import { newToken } from "@/server/auth/tokens";
import type { ServiceContext } from "@/server/context";
import { digestSubscriptions, planRequests, roles, savedArticles, subscriptions, userStatuses, users, type Role, type User, type UserStatus } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { jstToday } from "@/server/plans/dates";
import { getPlanView, pendingRequestJoin, planStatusSql, planStatuses, type PlanStatus } from "@/server/plans/plans";

/**
 * Account administration (US-10 … US-13, US-17). Every write goes through
 * `authorize`, which applies PERM-17…22, writes the "denied" audit record and
 * throws 403 on refusal — so the API, not only the UI, enforces the rules.
 *
 * Agreed behaviours:
 * - Admins never set passwords for others; the only option is sending a
 *   reset link (AC-11.07/08). Accounts created by an admin receive a
 *   set-your-password link instead of a password.
 * - Removing the last active system admin is refused with 409 and recorded
 *   as a denied operation (AC-10.05–07).
 * - Lock, delete and role change end every session of the target at once (US-17).
 */

const emailSchema = z.email();

function loadTarget(ctx: ServiceContext, id: string): User {
  const target = ctx.db.select().from(users).where(eq(users.id, id)).get();
  if (!target || target.deletedAt) throw new AppError("not_found", "アカウントが見つかりません。");
  return target;
}

const targetOf = (user: Pick<User, "id" | "email">) => ({ type: "user", id: user.id, label: user.email });

function authorize(
  ctx: ServiceContext,
  actor: Actor,
  op: AccountOp,
  target: User | null,
  options: { newRole?: Role; targetLabel?: string } = {}
): UserActor {
  const auditTarget = target ? targetOf(target) : { type: "user", label: options.targetLabel ?? null };
  const admin = requireRoles(ctx, actor, accountAdminRoles, `account.${op}`, auditTarget);
  if (!canManageAccount(admin.user, target, op, options.newRole)) {
    deny(ctx, actor, `account.${op}`, auditTarget);
  }
  if (target && removesLastSystemAdmin(ctx.db, target, op, options.newRole)) {
    recordPermissionDenied(ctx.db, {
      actor: toAuditActor(admin),
      attemptedAction: `account.${op}`,
      target: auditTarget,
      note: "last_system_admin",
      ip: ctx.ip,
      at: ctx.now,
    });
    throw new AppError(
      "conflict",
      "有効なシステム管理者が1人もいなくなるため、この操作は実行できません。",
      "last_system_admin"
    );
  }
  return admin;
}

function audit(ctx: ServiceContext, tx: Parameters<typeof recordAudit>[0], admin: UserActor, action: AuditAction, target: User, note?: string) {
  recordAudit(tx, { actor: toAuditActor(admin), action, target: targetOf(target), result: "success", note, ip: ctx.ip, at: ctx.now });
}

function parseRole(value: unknown): Role {
  if (typeof value !== "string" || !(roles as readonly string[]).includes(value)) {
    throw new AppError("validation", "ロールが正しくありません。", "invalid_role", { role: "ロールを選択してください。" });
  }
  return value as Role;
}

function parseEmail(value: string): string {
  const email = normaliseEmail(value ?? "");
  if (!emailSchema.safeParse(email).success) {
    throw new AppError("validation", "入力内容を確認してください。", "invalid_email", { email: "メールアドレスの形式が正しくありません。" });
  }
  return email;
}

function assertEmailFree(ctx: ServiceContext, email: string, exceptId?: string) {
  const other = ctx.db.select({ id: users.id }).from(users).where(eq(users.email, email)).get();
  if (other && other.id !== exceptId) {
    throw new AppError("conflict", "このメールアドレスはすでに使用されています。", "email_taken", { email: "このメールアドレスはすでに使用されています。" });
  }
}

// ---------------------------------------------------------------------------
// Reads (US-13)
// ---------------------------------------------------------------------------

export type UserListQuery = {
  role?: Role;
  status?: UserStatus;
  planStatus?: PlanStatus;
  q?: string;
  page?: number;
};

export type UserListRow = {
  id: string;
  email: string;
  displayName: string | null;
  role: Role;
  status: UserStatus;
  emailVerified: boolean;
  planStatus: PlanStatus;
  createdAt: Date;
  lastLoginAt: Date | null;
  /** What the viewer may do with this row (read-only rows for admins, AC-13.10). */
  allowed: ReturnType<typeof permittedOps>;
};

export function listUsers(ctx: ServiceContext, actor: Actor, query: UserListQuery = {}) {
  const viewer = requireRoles(ctx, actor, accountAdminRoles, "account.list", { type: "user" });
  const planStatus = planStatusSql(jstToday(ctx.now));

  const conditions: SQL[] = [isNull(users.deletedAt)];
  if (query.role && (roles as readonly string[]).includes(query.role)) conditions.push(eq(users.role, query.role));
  if (query.status && (userStatuses as readonly string[]).includes(query.status)) conditions.push(eq(users.status, query.status));
  if (query.planStatus && (planStatuses as readonly string[]).includes(query.planStatus)) {
    // Plan status is a member concept: editorial accounts never match a plan filter (AC-13.04).
    conditions.push(eq(users.role, "member"), sql`${planStatus} = ${query.planStatus}`);
  }
  const q = query.q?.trim().toLowerCase();
  if (q) {
    // Case-insensitive substring match on email or display name (AC-13.06 agreed: partial match).
    const pattern = `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    conditions.push(
      sql`(lower(${users.email}) LIKE ${pattern} ESCAPE '\\' OR lower(coalesce(${users.displayName}, '')) LIKE ${pattern} ESCAPE '\\')`
    );
  }
  const where = and(...conditions);

  const pageSize = ctx.config.admin.userListPageSize;
  const page = Math.max(1, Math.floor(query.page ?? 1));
  const rows = ctx.db
    .select({
      id: users.id,
      email: users.email,
      displayName: users.displayName,
      role: users.role,
      status: users.status,
      emailVerifiedAt: users.emailVerifiedAt,
      planStatus,
      createdAt: users.createdAt,
      lastLoginAt: users.lastLoginAt,
    })
    .from(users)
    .leftJoin(subscriptions, eq(subscriptions.userId, users.id))
    .leftJoin(planRequests, pendingRequestJoin)
    .where(where)
    .orderBy(asc(users.email))
    .limit(pageSize)
    .offset((page - 1) * pageSize)
    .all();
  const [{ total }] = ctx.db
    .select({ total: count() })
    .from(users)
    .leftJoin(subscriptions, eq(subscriptions.userId, users.id))
    .leftJoin(planRequests, pendingRequestJoin)
    .where(where)
    .all();

  return {
    rows: rows.map(({ emailVerifiedAt, ...row }): UserListRow => ({
      ...row,
      emailVerified: Boolean(emailVerifiedAt),
      allowed: permittedOps(viewer.user, row),
    })),
    total,
    page,
    pageSize,
  };
}

export function getUserDetail(ctx: ServiceContext, actor: Actor, id: string) {
  const viewer = requireRoles(ctx, actor, accountAdminRoles, "account.view", { type: "user", id });
  const target = loadTarget(ctx, id);
  return {
    user: {
      id: target.id,
      email: target.email,
      displayName: target.displayName,
      role: target.role,
      status: target.status,
      emailVerified: Boolean(target.emailVerifiedAt),
      mustChangePassword: target.mustChangePassword,
      createdAt: target.createdAt,
      lastLoginAt: target.lastLoginAt,
    },
    plan: target.role === "member" ? getPlanView(ctx, target.id) : null,
    allowed: permittedOps(viewer.user, target),
    assignableRoles: assignableRoles(viewer.user),
    isSelf: viewer.user.id === target.id,
  };
}

// ---------------------------------------------------------------------------
// Writes (US-10, US-11, US-12, US-17)
// ---------------------------------------------------------------------------

export async function createAccount(
  ctx: ServiceContext,
  actor: Actor,
  input: { email: string; displayName?: string; role: unknown }
): Promise<{ id: string }> {
  const role = parseRole(input.role);
  const admin = authorize(ctx, actor, "create", null, { newRole: role, targetLabel: input.email });
  const email = parseEmail(input.email);
  assertEmailFree(ctx, email);

  // No usable password: the owner sets one through the emailed link (AC-11.07).
  const passwordHash = await hashPassword(newToken());
  const id = randomUUID();
  const created = ctx.db.transaction((tx) => {
    tx.insert(users)
      .values({
        id,
        email,
        displayName: input.displayName?.trim() || null,
        passwordHash,
        role,
        status: "active",
        createdAt: ctx.now,
      })
      .run();
    const user = tx.select().from(users).where(eq(users.id, id)).get()!;
    audit(ctx, tx, admin, "account.create", user, `role=${role}`);
    return user;
  });
  sendResetLink(ctx, created, "setup");
  return { id };
}

export function updateAccount(ctx: ServiceContext, actor: Actor, id: string, input: { email?: string; displayName?: string }) {
  const target = loadTarget(ctx, id);
  const admin = authorize(ctx, actor, "update", target);
  const email = input.email !== undefined ? parseEmail(input.email) : target.email;
  if (email !== target.email) assertEmailFree(ctx, email, target.id);
  const displayName = input.displayName !== undefined ? input.displayName.trim() || null : target.displayName;

  ctx.db.transaction((tx) => {
    tx.update(users).set({ email, displayName, updatedAt: ctx.now }).where(eq(users.id, id)).run();
    const changes = [email !== target.email && `email ${target.email}→${email}`, displayName !== target.displayName && "display_name"];
    audit(ctx, tx, admin, "account.update", target, changes.filter(Boolean).join(", ") || "no changes");
  });
}

export function setAccountLocked(ctx: ServiceContext, actor: Actor, id: string, locked: boolean) {
  const target = loadTarget(ctx, id);
  const admin = authorize(ctx, actor, locked ? "lock" : "unlock", target);
  const status: UserStatus = locked ? "locked" : "active";
  if (target.status === status) return;

  ctx.db.transaction((tx) => {
    tx.update(users).set({ status, updatedAt: ctx.now }).where(eq(users.id, id)).run();
    // Articles are untouched on lock (ASM-02); only the sessions end (AC-17.01).
    if (locked) invalidateUserSessions(tx, id, ctx.now);
    audit(ctx, tx, admin, locked ? "account.lock" : "account.unlock", target);
  });
}

export function changeRole(ctx: ServiceContext, actor: Actor, id: string, rawRole: unknown) {
  const newRole = parseRole(rawRole);
  const target = loadTarget(ctx, id);
  const admin = authorize(ctx, actor, "change_role", target, { newRole });
  if (target.role === newRole) {
    throw new AppError("validation", "現在と同じロールです。", "same_role", { role: "現在と異なるロールを選択してください。" });
  }

  ctx.db.transaction((tx) => {
    tx.update(users).set({ role: newRole, updatedAt: ctx.now }).where(eq(users.id, id)).run();
    invalidateUserSessions(tx, id, ctx.now); // sign in again with the new role (AC-17.03)
    audit(ctx, tx, admin, "account.change_role", target, `${target.role}→${newRole}`);
  });
}

export function deleteAccount(ctx: ServiceContext, actor: Actor, id: string): { articlesMoved: number } {
  const target = loadTarget(ctx, id);
  const admin = authorize(ctx, actor, "delete", target);

  return ctx.db.transaction((tx) => {
    const articlesMoved = softDeleteAccount(tx, ctx, toAuditActor(admin), target);
    audit(ctx, tx, admin, "account.delete", target, `role=${target.role}`);
    return { articlesMoved };
  });
}

/**
 * The deletion itself, shared by admin deletion (US-10/11/17) and self-deletion
 * (US-64). Runs inside the caller's transaction; the caller writes its audit record.
 */
export function softDeleteAccount(
  tx: Parameters<Parameters<ServiceContext["db"]["transaction"]>[0]>[0],
  ctx: ServiceContext,
  actor: ReturnType<typeof toAuditActor>,
  target: User
): number {
  tx.update(users)
    .set({
      // Free the address for reuse; keep the original for traceability (AC-17.09).
      email: `deleted-${target.id}@deleted.invalid`,
      deletedEmail: target.email,
      deletedAt: ctx.now,
      status: "locked",
      updatedAt: ctx.now,
    })
    .where(eq(users.id, target.id))
    .run();
  invalidateUserSessions(tx, target.id, ctx.now);
  tx.update(planRequests)
    .set({ status: "withdrawn", processedAt: ctx.now, processedBy: actor.kind === "user" ? actor.id : null })
    .where(and(eq(planRequests.userId, target.id), eq(planRequests.status, "pending")))
    .run();
  // Personal reading data goes with the account (AC-64.05).
  tx.delete(savedArticles).where(eq(savedArticles.userId, target.id)).run();
  tx.delete(digestSubscriptions).where(eq(digestSubscriptions.userId, target.id)).run();
  return moveArticlesOfDeletedAccount(tx, ctx, actor, target.id);
}

export function sendPasswordResetFor(ctx: ServiceContext, actor: Actor, id: string) {
  const target = loadTarget(ctx, id);
  const admin = authorize(ctx, actor, "send_password_reset", target);
  sendResetLink(ctx, target);
  recordAudit(ctx.db, {
    actor: toAuditActor(admin),
    action: "account.send_password_reset",
    target: targetOf(target),
    result: "success",
    ip: ctx.ip,
    at: ctx.now,
  });
}

/** Anyone signed in may edit their own profile (AC-12.08). Role and status are not editable here. */
export function updateOwnProfile(ctx: ServiceContext, actor: Actor, input: { displayName: string }) {
  const self = requireUser(ctx, actor, "account.update", { type: "user" });
  const displayName = input.displayName.trim().slice(0, 80) || null;
  ctx.db.transaction((tx) => {
    tx.update(users).set({ displayName, updatedAt: ctx.now }).where(eq(users.id, self.user.id)).run();
    recordAudit(tx, {
      actor: toAuditActor(self),
      action: "account.update",
      target: targetOf(self.user),
      result: "success",
      note: "self: display_name",
      ip: ctx.ip,
      at: ctx.now,
    });
  });
}

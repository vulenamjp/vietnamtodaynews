import "server-only";

import { and, count, eq, isNull } from "drizzle-orm";

import type { Db } from "@/server/db/client";
import { users, type Role, type User } from "@/server/db/schema";

/**
 * Account-management rules (PERM-17 … PERM-22), as pure functions so the UI
 * (which buttons to show, AC-12.01/AC-13.10) and the services (which calls
 * to reject) share exactly one definition.
 */

export const accountOps = ["create", "update", "lock", "unlock", "delete", "change_role", "send_password_reset"] as const;
export type AccountOp = (typeof accountOps)[number];

export const privilegedRoles = ["system-admin", "admin"] as const satisfies readonly Role[];
const isPrivileged = (role: Role) => (privilegedRoles as readonly Role[]).includes(role);

export const roleLabels: Record<Role, string> = {
  "system-admin": "システム管理者",
  admin: "管理者",
  reviewer: "レビュアー",
  reporter: "記者",
  member: "会員",
};

/** Roles an actor may assign when creating an account or changing a role. */
export function assignableRoles(actor: Pick<User, "role">): Role[] {
  if (actor.role === "system-admin") return ["system-admin", "admin", "reviewer", "reporter", "member"];
  if (actor.role === "admin") return ["reviewer", "reporter", "member"];
  return [];
}

/**
 * Whether `actor` may perform `op` on `target`, ignoring the
 * "last active system admin" guard (checked separately against the DB).
 */
export function canManageAccount(
  actor: Pick<User, "id" | "role">,
  target: Pick<User, "id" | "role"> | null,
  op: AccountOp,
  newRole?: Role
): boolean {
  if (!isPrivileged(actor.role)) return false;
  if (actor.role === "system-admin") return true;

  // admin: never on admin / system-admin accounts, including their own (PERM-20/21/22).
  if (target && isPrivileged(target.role)) return false;
  if ((op === "create" || op === "change_role") && newRole && isPrivileged(newRole)) return false;
  return true;
}

export function permittedOps(actor: Pick<User, "id" | "role">, target: Pick<User, "id" | "role">) {
  return Object.fromEntries(
    accountOps.filter((op) => op !== "create").map((op) => [op, canManageAccount(actor, target, op)])
  ) as Record<Exclude<AccountOp, "create">, boolean>;
}

export function countActiveSystemAdmins(db: Pick<Db, "select">): number {
  const [{ total }] = db
    .select({ total: count() })
    .from(users)
    .where(and(eq(users.role, "system-admin"), eq(users.status, "active"), isNull(users.deletedAt)))
    .all();
  return total;
}

/** PERM-22 / AC-10.05–07: the system always keeps at least one active system admin. */
export function removesLastSystemAdmin(
  db: Pick<Db, "select">,
  target: Pick<User, "role" | "status">,
  op: AccountOp,
  newRole?: Role
): boolean {
  if (target.role !== "system-admin" || target.status !== "active") return false;
  const removes = op === "lock" || op === "delete" || (op === "change_role" && newRole !== "system-admin");
  return removes && countActiveSystemAdmins(db) <= 1;
}

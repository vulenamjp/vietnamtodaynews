import "server-only";

import { listAuditLog, type AuditQuery } from "@/server/audit/audit-log";
import { accountAdminRoles, requireRoles, type Actor } from "@/server/auth/actor";
import type { ServiceContext } from "@/server/context";

/**
 * Audit log for system admins and admins only (PERM-23, AC-14.10/11). A
 * refused call is itself recorded as a denied event by `requireRoles`.
 */
export function viewAuditLog(ctx: ServiceContext, actor: Actor, query: AuditQuery) {
  requireRoles(ctx, actor, accountAdminRoles, "audit.view", { type: "audit_log" });
  return listAuditLog(ctx.db, { ...query, pageSize: query.pageSize ?? 50 });
}

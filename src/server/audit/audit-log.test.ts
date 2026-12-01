import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  auditActions,
  listAuditLog,
  recordAudit,
  recordPermissionDenied,
  type AuditEntry,
} from "@/server/audit/audit-log";
import type { Db } from "@/server/db/client";
import { closeDb, createTestDb } from "@/server/testing/test-db";

let db: Db;
beforeEach(() => {
  db = createTestDb();
});
afterEach(() => closeDb(db));

const admin = { kind: "user", id: "u-admin1", label: "admin1@test.local" } as const;

function sampleEvents() {
  const at = (minute: number) => new Date(Date.UTC(2026, 10, 30, 3, minute));
  const events: AuditEntry[] = [
    { actor: admin, action: "account.lock", target: { type: "user", id: "u-locked", label: "member_locked@test.local" }, result: "success", at: at(1) },
    { actor: admin, action: "plan.activate", target: { type: "plan", id: "p-1", label: "member_pending@test.local" }, result: "success", at: at(2) },
    { actor: { kind: "anonymous", label: "member_active@test.local" }, action: "auth.login_failed", target: { type: "user", label: "member_active@test.local" }, result: "denied", ip: "203.0.113.5", at: at(3) },
    { actor: admin, action: "plan.cancel", target: { type: "plan", id: "p-2" }, result: "success", note: "Refund requested", at: at(4) },
    { actor: { kind: "system", job: "plan-expiry" }, action: "plan.expire", target: { type: "plan", id: "p-3" }, result: "success", at: at(5) },
  ];
  for (const event of events) recordAudit(db, event);
  recordPermissionDenied(db, {
    actor: admin,
    attemptedAction: "account.update",
    target: { type: "user", id: "u-sys1", label: "sysadmin1@test.local" },
    at: at(6),
  });
}

describe("US-14 audit log", () => {
  it("AC-14.01 every record has actor, time, action, target, result (+ note when given)", () => {
    sampleEvents();
    const { rows } = listAuditLog(db, { pageSize: 100 });

    expect(rows).toHaveLength(6);
    for (const row of rows) {
      expect(row.actorLabel).toBeTruthy();
      expect(row.occurredAt).toBeInstanceOf(Date);
      expect(row.action).toBeTruthy();
      expect(row.targetType).toBeTruthy();
      expect(["success", "denied"]).toContain(row.result);
    }
    expect(rows.find((r) => r.action === "plan.cancel")?.note).toBe("Refund requested");
  });

  it("AC-14.02–04 the catalogue covers 7 account, 4 plan and 13 article event types", () => {
    expect(auditActions.account).toHaveLength(7);
    expect(auditActions.plan).toHaveLength(4);
    expect(auditActions.article).toHaveLength(13);
  });

  it("AC-14.03 a job is recorded as a system actor", () => {
    sampleEvents();
    const [row] = listAuditLog(db, { action: "plan.expire" }).rows;
    expect(row).toMatchObject({ actorId: null, actorLabel: "system:plan-expiry" });
  });

  it("AC-14.05 a failed sign-in records the attempted email and IP", () => {
    sampleEvents();
    const [row] = listAuditLog(db, { action: "auth.login_failed" }).rows;
    expect(row).toMatchObject({ actorLabel: "anonymous:member_active@test.local", ip: "203.0.113.5", result: "denied" });
  });

  it("AC-14.07 a permission denial is recorded with result = denied and the attempted action", () => {
    sampleEvents();
    const [row] = listAuditLog(db, { action: "auth.permission_denied" }).rows;
    expect(row).toMatchObject({
      actorId: "u-admin1",
      targetId: "u-sys1",
      result: "denied",
      note: "account.update",
    });
  });

  describe("AC-14.08 append-only at the database layer (app connection, direct SQL)", () => {
    it("rejects UPDATE", () => {
      sampleEvents();
      const sqlite = db.$client;
      expect(() => sqlite.prepare("UPDATE audit_log SET result = 'success'").run()).toThrow(/append-only/);
      expect(listAuditLog(db, { result: "denied" }).total).toBe(2);
    });

    it("rejects DELETE", () => {
      sampleEvents();
      const sqlite = db.$client;
      expect(() => sqlite.prepare("DELETE FROM audit_log").run()).toThrow(/append-only/);
      expect(listAuditLog(db).total).toBe(6);
    });

    it("still accepts INSERT", () => {
      sampleEvents();
      recordAudit(db, { actor: admin, action: "account.unlock", target: { type: "user", id: "u-locked" }, result: "success" });
      expect(listAuditLog(db).total).toBe(7);
    });
  });

  it("AC-14.10 filters by actor, action, result and searches by target, newest first", () => {
    sampleEvents();

    const byActor = listAuditLog(db, { actorId: "u-admin1", pageSize: 100 });
    expect(byActor.total).toBe(4);
    expect(byActor.rows.every((r) => r.actorId === "u-admin1")).toBe(true);

    expect(listAuditLog(db, { result: "denied" }).rows.map((r) => r.action)).toEqual([
      "auth.permission_denied",
      "auth.login_failed",
    ]);

    const byTarget = listAuditLog(db, { target: "sysadmin1" });
    expect(byTarget.rows.map((r) => r.targetId)).toEqual(["u-sys1"]);

    // LIKE wildcards in the search term are literal, not patterns.
    expect(listAuditLog(db, { target: "%" }).total).toBe(0);
  });

  it("AC-14.10 paginates", () => {
    sampleEvents();
    const first = listAuditLog(db, { page: 1, pageSize: 4 });
    const second = listAuditLog(db, { page: 2, pageSize: 4 });

    expect(first).toMatchObject({ total: 6, page: 1, pageSize: 4 });
    expect(first.rows).toHaveLength(4);
    expect(second.rows).toHaveLength(2);
    expect(new Set([...first.rows, ...second.rows].map((r) => r.id)).size).toBe(6);
  });

  it("AC-14.09 the audit module exposes no update or delete operation", async () => {
    const auditModule = await import("@/server/audit/audit-log");
    const exported = Object.keys(auditModule);
    expect(exported.filter((name) => /update|delete|remove|edit|purge|clear/i.test(name))).toEqual([]);
  });
});

import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  changeRole,
  createAccount,
  deleteAccount,
  getUserDetail,
  listUsers,
  sendPasswordResetFor,
  setAccountLocked,
  updateAccount,
  updateOwnProfile,
} from "@/server/accounts/accounts";
import { listAuditLog } from "@/server/audit/audit-log";
import { viewAuditLog } from "@/server/audit/audit-view";
import { login } from "@/server/auth/login";
import { changePassword } from "@/server/auth/password-flows";
import { resolveSession } from "@/server/auth/sessions";
import { articles, users } from "@/server/db/schema";
import { createHarness, DAY, type Harness } from "@/server/testing/test-context";

let h: Harness;
beforeEach(async () => {
  h = await createHarness();
});
afterEach(() => h.close());

const id = (email: string) => h.userRow(email).id;
const lastAudit = () => listAuditLog(h.db, { pageSize: 1 }).rows[0];
const deniedCount = () => listAuditLog(h.db, { result: "denied" }).total;

async function sessionOf(email: string, password: string) {
  const result = await login(h.ctx(), { email, password, remember: false });
  if (!result.ok) throw new Error(`login failed for ${email}`);
  return result.session;
}

/** Runs `fn`, expects a 403 and exactly one new "denied" audit record. */
function expectDenied(fn: () => unknown, code: "forbidden" | "unauthenticated" = "forbidden") {
  const before = deniedCount();
  let caught: unknown;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  expect(caught).toMatchObject({ code });
  expect(deniedCount()).toBe(before + 1);
  expect(lastAudit()).toMatchObject({ result: "denied", action: "auth.permission_denied" });
}

describe("US-10 system admin manages every account", () => {
  const SYS = "sysadmin1@test.local";

  it("AC-10.01 creates accounts in all five roles, each audited, each mailed a set-password link", async () => {
    const roles = ["reviewer", "reporter", "member", "admin", "system-admin"] as const;
    for (const role of roles) {
      await createAccount(h.ctx(), h.as(SYS), { email: `new-${role}@test.local`, role });
      expect(h.userRow(`new-${role}@test.local`).role).toBe(role);
      expect(h.mailTo(`new-${role}@test.local`)).toHaveLength(1);
    }
    expect(listAuditLog(h.db, { action: "account.create" }).total).toBe(5);
  });

  it("AC-10.03 edits, locks, unlocks and deletes another admin; lock ends their sessions", async () => {
    const session = await sessionOf("admin2@test.local", "Admin#2-Test");
    const admin2 = id("admin2@test.local");

    updateAccount(h.ctx(), h.as(SYS), admin2, { displayName: "管理者2（更新）" });
    setAccountLocked(h.ctx(), h.as(SYS), admin2, true);
    expect(resolveSession(h.db, session.token, h.now)).toBeNull();
    setAccountLocked(h.ctx(), h.as(SYS), admin2, false);
    deleteAccount(h.ctx(), h.as(SYS), admin2);

    const actions = listAuditLog(h.db, { pageSize: 100 }).rows.map((r) => r.action);
    for (const a of ["account.update", "account.lock", "account.unlock", "account.delete"]) expect(actions).toContain(a);
    expect(h.db.select().from(users).where(eq(users.id, admin2)).get()).toMatchObject({ deletedEmail: "admin2@test.local" });
  });

  it("AC-10.04/08 acts on another system admin while one stays active", () => {
    setAccountLocked(h.ctx(), h.as(SYS), id("sysadmin2@test.local"), true);
    expect(h.userRow("sysadmin2@test.local").status).toBe("locked");
  });

  it("AC-10.05/06/07 the last active system admin cannot demote, lock or delete themself", () => {
    setAccountLocked(h.ctx(), h.as(SYS), id("sysadmin2@test.local"), true);
    const self = id(SYS);
    for (const op of [
      () => changeRole(h.ctx(), h.as(SYS), self, "admin"),
      () => setAccountLocked(h.ctx(), h.as(SYS), self, true),
      () => deleteAccount(h.ctx(), h.as(SYS), self),
    ]) {
      const before = deniedCount();
      expect(op).toThrow(expect.objectContaining({ code: "conflict", reason: "last_system_admin" }));
      expect(deniedCount()).toBe(before + 1);
    }
    expect(h.userRow(SYS)).toMatchObject({ role: "system-admin", status: "active", deletedAt: null });
  });

  it("AC-10.11 / AC-17.03 a role change ends the target's sessions", async () => {
    const session = await sessionOf("reporter1@test.local", "Reporter#1-Test");
    changeRole(h.ctx(), h.as(SYS), id("reporter1@test.local"), "reviewer");
    expect(resolveSession(h.db, session.token, h.now)).toBeNull();
    const again = await sessionOf("reporter1@test.local", "Reporter#1-Test");
    expect(resolveSession(h.db, again.token, h.now)?.user.role).toBe("reviewer");
  });
});

describe("US-11 admin manages reviewer, reporter and member accounts", () => {
  const ADMIN = "admin1@test.local";

  it.each(["reviewer", "reporter", "member"] as const)("AC-11.01–03 full lifecycle of a %s", async (role) => {
    const email = `created-by-admin-${role}@test.local`;
    const { id: newId } = await createAccount(h.ctx(), h.as(ADMIN), { email, role });
    updateAccount(h.ctx(), h.as(ADMIN), newId, { displayName: "変更後" });
    setAccountLocked(h.ctx(), h.as(ADMIN), newId, true);
    setAccountLocked(h.ctx(), h.as(ADMIN), newId, false);
    deleteAccount(h.ctx(), h.as(ADMIN), newId);
    expect(h.db.select().from(users).where(eq(users.id, newId)).get()?.deletedAt).not.toBeNull();
  });

  it.each(["admin", "system-admin"] as const)("AC-11.04 / AC-12.07 cannot create an %s account", async (role) => {
    const before = deniedCount();
    await expect(createAccount(h.ctx(), h.as(ADMIN), { email: "x@test.local", role })).rejects.toMatchObject({ code: "forbidden" });
    expect(deniedCount()).toBe(before + 1);
    expect(h.db.select().from(users).where(eq(users.email, "x@test.local")).get()).toBeUndefined();
  });

  it("AC-11.05 cannot promote a member to admin", () => {
    expectDenied(() => changeRole(h.ctx(), h.as(ADMIN), id("member_free@test.local"), "admin"));
    expect(h.userRow("member_free@test.local").role).toBe("member");
  });

  it("AC-11.06 / AC-12.10 cannot change, lock or delete their own account", () => {
    const self = id(ADMIN);
    expectDenied(() => changeRole(h.ctx(), h.as(ADMIN), self, "system-admin"));
    expectDenied(() => changeRole(h.ctx(), h.as(ADMIN), self, "member"));
    expectDenied(() => setAccountLocked(h.ctx(), h.as(ADMIN), self, true));
    expectDenied(() => deleteAccount(h.ctx(), h.as(ADMIN), self));
    expect(h.userRow(ADMIN)).toMatchObject({ role: "admin", status: "active" });
  });

  it("AC-11.07/08 / AC-04.12 the only password action is sending a reset link, which is audited", () => {
    const target = "member_active@test.local";
    const hashBefore = h.userRow(target).passwordHash;
    sendPasswordResetFor(h.ctx(), h.as(ADMIN), id(target));
    expect(h.mailTo(target).at(-1)?.subject).toContain("パスワード再設定");
    expect(lastAudit()).toMatchObject({ action: "account.send_password_reset", actorLabel: ADMIN, targetLabel: target, result: "success" });
    expect(h.userRow(target).passwordHash).toBe(hashBefore);
  });

  it.each(["reviewer1@test.local", "reporter1@test.local", "member_free@test.local"])(
    "AC-11.09 / AC-17.10 %s cannot use account management",
    async (email) => {
      const target = id("reporter2@test.local");
      expectDenied(() => setAccountLocked(h.ctx(), h.as(email), target, true));
      expectDenied(() => deleteAccount(h.ctx(), h.as(email), target));
      expectDenied(() => updateAccount(h.ctx(), h.as(email), target, { displayName: "x" }));
      expectDenied(() => changeRole(h.ctx(), h.as(email), target, "member"));
      const before = deniedCount();
      await expect(createAccount(h.ctx(), h.as(email), { email: "y@test.local", role: "member" })).rejects.toMatchObject({ code: "forbidden" });
      expect(deniedCount()).toBe(before + 1);
      expect(h.userRow("reporter2@test.local")).toMatchObject({ status: "active", deletedAt: null });
    }
  );
});

describe("US-12 admins cannot act on system admins or other admins", () => {
  const ADMIN = "admin1@test.local";

  it("AC-12.01/02 can view them read-only", () => {
    for (const email of ["sysadmin1@test.local", "admin2@test.local"]) {
      const detail = getUserDetail(h.ctx(), h.as(ADMIN), id(email));
      expect(detail.user.email).toBe(email);
      expect(Object.values(detail.allowed).every((allowed) => !allowed)).toBe(true);
    }
  });

  it("AC-12.03–06 every write on a system admin or another admin is 403 + audit", () => {
    for (const email of ["sysadmin1@test.local", "admin2@test.local"]) {
      const target = id(email);
      expectDenied(() => updateAccount(h.ctx(), h.as(ADMIN), target, { displayName: "x" }));
      expectDenied(() => setAccountLocked(h.ctx(), h.as(ADMIN), target, true));
      expectDenied(() => changeRole(h.ctx(), h.as(ADMIN), target, "member"));
      expectDenied(() => sendPasswordResetFor(h.ctx(), h.as(ADMIN), target));
      expectDenied(() => deleteAccount(h.ctx(), h.as(ADMIN), target));
      expect(lastAudit()).toMatchObject({ actorLabel: ADMIN, targetId: target });
      expect(h.userRow(email)).toMatchObject({ status: "active", deletedAt: null });
    }
  });

  it("AC-12.08 edits their own profile, audited with themself as target", () => {
    updateOwnProfile(h.ctx(), h.as(ADMIN), { displayName: "新しい表示名" });
    expect(h.userRow(ADMIN).displayName).toBe("新しい表示名");
    expect(lastAudit()).toMatchObject({ action: "account.update", targetId: id(ADMIN) });
  });

  it("AC-12.09 changes their own password", async () => {
    await changePassword(h.ctx(), h.as(ADMIN), { currentPassword: "Admin#1-Test", newPassword: "Admin#1-New-Test" });
    expect((await login(h.ctx(), { email: ADMIN, password: "Admin#1-New-Test", remember: false })).ok).toBe(true);
  });
});

describe("US-13 user list and search", () => {
  const ADMIN = "admin1@test.local";
  const list = (query: Parameters<typeof listUsers>[2] = {}, who = ADMIN) => listUsers(h.ctx(), h.as(who), query);

  it("AC-13.01 paginates without duplicates or gaps", () => {
    const pageSize = h.config.admin.userListPageSize;
    expect(pageSize).toBe(20);
    const all = list();
    expect(all.total).toBe(14);
    const small = h.ctx({ config: { ...h.config, admin: { userListPageSize: 5 } } });
    const pages = [1, 2, 3].map((page) => listUsers(small, h.as(ADMIN), { page }).rows.map((r) => r.id));
    expect(pages.map((p) => p.length)).toEqual([5, 5, 4]);
    expect(new Set(pages.flat()).size).toBe(14);
  });

  it.each(["system-admin", "admin", "reviewer", "reporter", "member"] as const)("AC-13.02 filter by role %s", (role) => {
    const rows = list({ role }).rows;
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.role === role)).toBe(true);
  });

  it("AC-13.03 filter by account status", () => {
    expect(list({ status: "locked" }).rows.map((r) => r.email)).toEqual(["member_locked@test.local"]);
    expect(list({ status: "active" }).rows.some((r) => r.email === "member_locked@test.local")).toBe(false);
  });

  it.each([
    ["none", ["member_free@test.local", "member_locked@test.local"]],
    ["pending", ["member_pending@test.local"]],
    ["active", ["member_active@test.local", "member_expiring@test.local"]],
    ["expired", ["member_expired@test.local"]],
    ["cancelled", ["member_cancelled@test.local"]],
  ] as const)("AC-13.04 filter by plan status %s", (planStatus, expected) => {
    expect(list({ planStatus }).rows.map((r) => r.email)).toEqual(expected);
  });

  it("AC-13.05 combined filters intersect; an empty combination is a valid empty list", () => {
    expect(list({ role: "member", planStatus: "active", status: "active" }).rows.map((r) => r.email)).toContain("member_active@test.local");
    expect(list({ role: "member", planStatus: "active", status: "locked" })).toMatchObject({ rows: [], total: 0 });
  });

  it("AC-13.06/07/08 search by full email, fragment, display name; no hit is empty", () => {
    expect(list({ q: "member_active@test.local" }).rows).toHaveLength(1);
    expect(list({ q: "MEMBER_EXP" }).rows.map((r) => r.email)).toEqual(["member_expired@test.local", "member_expiring@test.local"]);
    expect(list({ q: "山田" }).rows.map((r) => r.email)).toEqual(["reporter1@test.local"]);
    expect(list({ q: "zzz-not-exist-123" })).toMatchObject({ rows: [], total: 0 });
    expect(list({ q: "%" }).total).toBe(0);
  });

  it.each(["reviewer1@test.local", "reporter1@test.local", "member_active@test.local"])("AC-13.09 %s cannot list users", (email) => {
    expectDenied(() => list({}, email));
  });

  it("AC-13.09 anonymous gets 401 and the attempt is audited", () => {
    expectDenied(() => listUsers(h.ctx(), h.anonymous, {}), "unauthenticated");
  });

  it("AC-13.10 admin sees system admins and other admins as read-only rows", () => {
    const rows = list().rows;
    const flags = (email: string) => rows.find((r) => r.email === email)!.allowed;
    expect(Object.values(flags("sysadmin1@test.local")).some(Boolean)).toBe(false);
    expect(Object.values(flags("admin2@test.local")).some(Boolean)).toBe(false);
    expect(Object.values(flags("reporter1@test.local")).every(Boolean)).toBe(true);
  });
});

describe("US-14 audit log access", () => {
  it("AC-14.10 system admin and admin can read and filter it", () => {
    expect(viewAuditLog(h.ctx(), h.as("sysadmin1@test.local"), {}).rows).toBeDefined();
    setAccountLocked(h.ctx(), h.as("admin1@test.local"), id("member_free@test.local"), true);
    const filtered = viewAuditLog(h.ctx(), h.as("admin1@test.local"), { action: "account.lock" });
    expect(filtered.rows.every((r) => r.action === "account.lock")).toBe(true);
  });

  it.each(["reviewer1@test.local", "reporter1@test.local", "member_active@test.local"])("AC-14.11 %s is refused and the refusal is logged", (email) => {
    expectDenied(() => viewAuditLog(h.ctx(), h.as(email), {}));
    expect(lastAudit()).toMatchObject({ actorLabel: email, note: "audit.view" });
  });
});

describe("US-17 locked or deleted editorial accounts", () => {
  const ADMIN = "admin1@test.local";

  function seedArticles(ownerEmail: string) {
    const ownerId = id(ownerEmail);
    const rows = (["draft", "in_review", "published"] as const).map((status) => ({
      id: `${ownerEmail}-${status}`,
      slug: `${ownerEmail.split("@")[0]}-${status}`,
      title: `記事 ${status}`,
      authorId: ownerId,
      status,
      contentKey: `articles/${status}/v1.html`,
      originalPublishedAt: status === "published" ? new Date("2026-11-20T00:00:00Z") : null,
    }));
    h.db.insert(articles).values(rows).run();
    return rows.map((r) => r.id);
  }
  const article = (articleId: string) => h.db.select().from(articles).where(eq(articles.id, articleId)).get()!;

  it("AC-17.01/04/05 lock ends sessions and leaves every article as it was; unlock restores access", async () => {
    const ids = seedArticles("reporter1@test.local");
    const session = await sessionOf("reporter1@test.local", "Reporter#1-Test");
    const before = ids.map(article);

    setAccountLocked(h.ctx(), h.as(ADMIN), id("reporter1@test.local"), true);
    expect(resolveSession(h.db, session.token, h.now)).toBeNull();
    expect((await login(h.ctx(), { email: "reporter1@test.local", password: "Reporter#1-Test", remember: false })).ok).toBe(false);
    expect(ids.map(article)).toEqual(before);
    expect(listAuditLog(h.db, { pageSize: 100 }).rows.filter((r) => r.action.startsWith("article."))).toHaveLength(0);

    setAccountLocked(h.ctx(), h.as(ADMIN), id("reporter1@test.local"), false);
    expect((await login(h.ctx(), { email: "reporter1@test.local", password: "Reporter#1-Test", remember: false })).ok).toBe(true);
  });

  it("AC-17.02/06/07/09 delete: sessions end, all articles go to holding with a 30-day purge date, published is unpublished first", async () => {
    const ids = seedArticles("reporter2@test.local");
    const session = await sessionOf("reporter2@test.local", "Reporter#2-Test");

    const result = deleteAccount(h.ctx(), h.as(ADMIN), id("reporter2@test.local"));

    expect(result.articlesMoved).toBe(3);
    expect(resolveSession(h.db, session.token, h.now)).toBeNull();
    for (const articleId of ids) {
      expect(article(articleId)).toMatchObject({
        status: "deleted",
        deletedAt: h.now,
        purgeAfter: new Date(h.now.getTime() + 30 * DAY),
        authorId: id("reporter2@test.local"), // ownership stays traceable
      });
    }
    const actions = listAuditLog(h.db, { pageSize: 100 }).rows.map((r) => r.action);
    expect(actions.filter((a) => a === "article.delete")).toHaveLength(3);
    expect(actions.filter((a) => a === "article.unpublish")).toHaveLength(1);
    expect(actions).toContain("account.delete");
  });
});

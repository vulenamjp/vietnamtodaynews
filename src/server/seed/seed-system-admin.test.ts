// TEST DATA: the seed credentials below are the sample values from US-15.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { listAuditLog } from "@/server/audit/audit-log";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import type { Db } from "@/server/db/client";
import { users } from "@/server/db/schema";
import { SeedConfigError, seedFirstSystemAdmin } from "@/server/seed/seed-system-admin";
import { closeDb, createTestDb } from "@/server/testing/test-db";

const SEED_EMAIL = "seed-admin@test.local";
const SEED_PASSWORD = "Seed#Admin-Test-1";
const CHANGED_PASSWORD = "Seed#Admin-Test-2";
const env = { SEED_ADMIN_EMAIL: SEED_EMAIL, SEED_ADMIN_PASSWORD: SEED_PASSWORD };

let db: Db;
beforeEach(() => {
  db = createTestDb();
});
afterEach(() => closeDb(db));

const allUsers = () => db.select().from(users).all();
const systemAdmins = () => db.select().from(users).where(eq(users.role, "system-admin")).all();

describe("US-15 seed the first system admin", () => {
  it("AC-15.01 creates exactly one system admin from env, password hashed", async () => {
    const result = await seedFirstSystemAdmin(db, env);

    expect(result.status).toBe("created");
    const rows = allUsers();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ email: SEED_EMAIL, role: "system-admin", status: "active" });
    expect(rows[0].passwordHash).not.toContain(SEED_PASSWORD);
    expect(await verifyPassword(SEED_PASSWORD, rows[0].passwordHash)).toBe(true);
  });

  it("AC-15.01 normalises the email to lower case", async () => {
    await seedFirstSystemAdmin(db, { ...env, SEED_ADMIN_EMAIL: "  Seed-Admin@Test.Local " });
    expect(allUsers()[0].email).toBe(SEED_EMAIL);
  });

  it("AC-15.03 re-running does not create a duplicate", async () => {
    await seedFirstSystemAdmin(db, env);
    const second = await seedFirstSystemAdmin(db, env);

    expect(second).toEqual({ status: "skipped" });
    expect(allUsers()).toHaveLength(1);
  });

  it("AC-15.04 re-running does not overwrite a changed password", async () => {
    const created = await seedFirstSystemAdmin(db, env);
    if (created.status !== "created") throw new Error("expected seed to create the admin");
    db.update(users)
      .set({ passwordHash: await hashPassword(CHANGED_PASSWORD), mustChangePassword: false })
      .where(eq(users.id, created.userId))
      .run();

    await seedFirstSystemAdmin(db, env);

    const [admin] = allUsers();
    expect(await verifyPassword(CHANGED_PASSWORD, admin.passwordHash)).toBe(true);
    expect(await verifyPassword(SEED_PASSWORD, admin.passwordHash)).toBe(false);
    expect(admin.mustChangePassword).toBe(false);
  });

  it.each([
    ["AC-15.05", { SEED_ADMIN_PASSWORD: SEED_PASSWORD }, ["SEED_ADMIN_EMAIL"]],
    ["AC-15.06", { SEED_ADMIN_EMAIL: SEED_EMAIL }, ["SEED_ADMIN_PASSWORD"]],
    ["AC-15.07", {}, ["SEED_ADMIN_EMAIL", "SEED_ADMIN_PASSWORD"]],
  ] as const)("%s missing variables: clear error naming them, nothing created", async (_id, partialEnv, missing) => {
    const error = await seedFirstSystemAdmin(db, partialEnv).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(SeedConfigError);
    expect((error as SeedConfigError).missing).toEqual(missing);
    for (const name of missing) expect((error as Error).message).toContain(name);
    expect((error as Error).message).not.toContain(SEED_PASSWORD);
    expect(allUsers()).toHaveLength(0);
  });

  it("AC-15.05 a blank (whitespace-only) value counts as missing", async () => {
    await expect(seedFirstSystemAdmin(db, { ...env, SEED_ADMIN_EMAIL: "   " })).rejects.toThrow("SEED_ADMIN_EMAIL");
    expect(allUsers()).toHaveLength(0);
  });

  it("rejects an invalid email without creating anything", async () => {
    await expect(seedFirstSystemAdmin(db, { ...env, SEED_ADMIN_EMAIL: "not-an-email" })).rejects.toThrow(SeedConfigError);
    expect(allUsers()).toHaveLength(0);
  });

  it("AC-15.08 the seeded admin must change the password at first sign-in", async () => {
    await seedFirstSystemAdmin(db, env);
    expect(allUsers()[0].mustChangePassword).toBe(true);
  });

  it("AC-15.10 does not create a second system admin when one was created another way", async () => {
    db.insert(users)
      .values({
        id: "manual-admin",
        email: "manual@test.local",
        passwordHash: await hashPassword("Manual#Admin-Test"),
        role: "system-admin",
        status: "locked",
      })
      .run();

    const result = await seedFirstSystemAdmin(db, env);

    expect(result.status).toBe("skipped");
    expect(systemAdmins()).toHaveLength(1);
    expect(allUsers().map((u) => u.email)).toEqual(["manual@test.local"]);
  });

  it("records the seed in the audit log", async () => {
    await seedFirstSystemAdmin(db, env);
    const { rows } = listAuditLog(db);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ action: "system.seed_admin", actorLabel: "system:seed", result: "success" });
  });
});

describe("AC-15.02 seed credentials are not hard-coded in the source", () => {
  const root = process.cwd();
  const scanned = ["src", "scripts", "drizzle"];
  const rootFiles = ["next.config.ts", "drizzle.config.ts", "package.json", ".env.example"];
  // Test files and the clearly marked fixtures folder are allowed to hold sample data.
  const isTestData = (file: string) => file.endsWith(".test.ts") || file.includes(`${path.sep}testing${path.sep}`);

  function walk(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const full = path.join(dir, name);
      return statSync(full).isDirectory() ? walk(full) : [full];
    });
  }

  it("finds 0 occurrences of the sample email and password outside test data", () => {
    const files = [
      ...scanned.flatMap((dir) => walk(path.join(root, dir))),
      ...rootFiles.map((f) => path.join(root, f)).filter((f) => {
        try {
          return statSync(f).isFile();
        } catch {
          return false;
        }
      }),
    ].filter((file) => !isTestData(file));

    const offenders = files.filter((file) => {
      const text = readFileSync(file, "utf8");
      return text.includes(SEED_PASSWORD) || text.includes(SEED_EMAIL);
    });
    expect(offenders).toEqual([]);
  });
});

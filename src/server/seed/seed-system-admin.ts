import "server-only";

import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { z } from "zod";

import { recordAudit } from "@/server/audit/audit-log";
import { hashPassword } from "@/server/auth/password";
import type { Db } from "@/server/db/client";
import { users } from "@/server/db/schema";

/**
 * Seeds the first system admin (US-15).
 *
 * - Credentials come only from SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD (AC-15.02).
 * - Runs only when no system admin exists, however it was created
 *   (AC-15.03, AC-15.10); an existing password is never touched (AC-15.04).
 * - The account must change its password at first sign-in (AC-15.08).
 *
 * Agreed behaviour for a re-run (AC-15.03): exit 0 with
 * "a system admin already exists, skipping".
 */

export const SEED_ENV_VARS = ["SEED_ADMIN_EMAIL", "SEED_ADMIN_PASSWORD"] as const;

export class SeedConfigError extends Error {
  constructor(
    message: string,
    readonly missing: readonly string[]
  ) {
    super(message);
    this.name = "SeedConfigError";
  }
}

export type SeedResult = { status: "created"; userId: string; email: string } | { status: "skipped" };

const emailSchema = z.email();

/** Reads and validates the seed variables. Error messages never include the password value (AC-15.07). */
export function readSeedEnv(env: Record<string, string | undefined>) {
  const missing = SEED_ENV_VARS.filter((name) => !env[name]?.trim());
  if (missing.length > 0) {
    throw new SeedConfigError(`Missing required environment variable(s): ${missing.join(", ")}`, missing);
  }

  const email = env.SEED_ADMIN_EMAIL!.trim().toLowerCase();
  if (!emailSchema.safeParse(email).success) {
    throw new SeedConfigError("SEED_ADMIN_EMAIL is not a valid email address", []);
  }
  return { email, password: env.SEED_ADMIN_PASSWORD! };
}

export async function seedFirstSystemAdmin(db: Db, env: Record<string, string | undefined>): Promise<SeedResult> {
  // Validate before touching the database so a bad config creates nothing (AC-15.05–07).
  const { email, password } = readSeedEnv(env);

  if (hasSystemAdmin(db)) return { status: "skipped" };

  const passwordHash = await hashPassword(password);
  const userId = randomUUID();

  return db.transaction((tx) => {
    // Re-check inside the write transaction in case another seed ran meanwhile.
    if (hasSystemAdmin(tx)) return { status: "skipped" } as const;

    tx.insert(users)
      .values({
        id: userId,
        email,
        passwordHash,
        role: "system-admin",
        status: "active",
        mustChangePassword: true,
        emailVerifiedAt: new Date(),
      })
      .run();

    recordAudit(tx, {
      actor: { kind: "system", job: "seed" },
      action: "system.seed_admin",
      target: { type: "user", id: userId, label: email },
      result: "success",
    });

    return { status: "created", userId, email } as const;
  });
}

function hasSystemAdmin(db: Pick<Db, "select">): boolean {
  return db.select({ id: users.id }).from(users).where(eq(users.role, "system-admin")).limit(1).all().length > 0;
}

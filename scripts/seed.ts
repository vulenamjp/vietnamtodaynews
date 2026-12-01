import "./load-env";

import { getConfig } from "@/server/config";
import { closeDb, openDb } from "@/server/db/client";
import { SeedConfigError, seedFirstSystemAdmin } from "@/server/seed/seed-system-admin";

/**
 * `npm run db:seed` — creates the first system admin (US-15).
 * Reads SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD from the environment.
 * Exit codes: 0 created or skipped, 1 configuration error, 2 unexpected error.
 */
async function main() {
  const db = openDb(getConfig().database.file);
  try {
    const result = await seedFirstSystemAdmin(db, process.env);
    if (result.status === "created") {
      console.log(`Created system admin ${result.email}. A password change is required at first sign-in.`);
    } else {
      console.log("A system admin already exists, skipping.");
    }
  } finally {
    closeDb(db);
  }
}

main().catch((error: unknown) => {
  if (error instanceof SeedConfigError) {
    console.error(`Seed failed: ${error.message}`);
    process.exit(1);
  }
  console.error("Seed failed:", error instanceof Error ? error.message : error);
  process.exit(2);
});

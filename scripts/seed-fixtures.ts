import "./load-env";

import { getConfig } from "@/server/config";
import { closeDb, openDb } from "@/server/db/client";
import { seedTestActors } from "@/server/testing/fixtures";

/** `npm run db:seed:fixtures` — loads the shared test actors. Refuses to run in production. */
async function main() {
  const config = getConfig();
  if (config.env === "production") {
    console.error("Refusing to load test fixtures with NODE_ENV=production.");
    process.exit(1);
  }
  const db = openDb(config.database.file);
  try {
    const ids = await seedTestActors(db);
    console.log(`Loaded ${ids.size} test actors into ${config.database.file}.`);
  } finally {
    closeDb(db);
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(2);
});

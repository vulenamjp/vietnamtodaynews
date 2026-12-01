import "./load-env";

import { closeDb, getDb } from "@/server/db/client";
import { runJobsOnce } from "@/server/jobs/runner";

/** `npm run jobs:once` — runs every background job once (cron-friendly alternative to the in-process runner). */
async function main() {
  const db = getDb();
  console.log(await runJobsOnce(db));
  closeDb(db);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});

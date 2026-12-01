import "./load-env";

import path from "node:path";

import { getConfig } from "@/server/config";
import { createBackup, verifyBackup, type BackupReport, type BucketStores } from "@/server/db/backup";
import { closeDb, openDb } from "@/server/db/client";
import { getContentStore, getMediaStore } from "@/server/storage";

/**
 * `npm run db:backup [-- <dir>]` — online copy of the SQLite file, the private
 * content folder and the media folder into `.data/backups/<timestamp>` (or <dir>),
 * then a restore check of the copy.
 * `npm run db:verify-backup -- <dir>` — re-run the restore check on an existing copy.
 * With CONTENT_STORE_DRIVER / MEDIA_STORE_DRIVER=s3 (R2) those objects stay in
 * their buckets and are checked there instead of being copied.
 * Restoring is documented in docs/runbook.md. Exit code 1 if the check fails.
 */

function bucketStores(): BucketStores {
  const config = getConfig();
  return {
    content: config.contentStore.driver === "s3" ? getContentStore() : undefined,
    media: config.media.driver === "s3" ? getMediaStore() : undefined,
  };
}

function print(report: BackupReport) {
  console.log(`backup:     ${report.dir}`);
  console.log(`integrity:  ${report.integrity}`);
  console.log(`bodies checked in: ${report.checked.content}, images checked in: ${report.checked.media}`);
  for (const [table, n] of Object.entries(report.tables)) console.log(`  ${table.padEnd(18)} ${n}`);
  console.log(`missing article bodies: ${report.missingContent.length}${report.missingContent.length ? ` (${report.missingContent.slice(0, 5).join(", ")}…)` : ""}`);
  console.log(`missing images:         ${report.missingMedia.length}${report.missingMedia.length ? ` (${report.missingMedia.slice(0, 5).join(", ")}…)` : ""}`);
  const ok = report.integrity === "ok" && !report.missingContent.length && !report.missingMedia.length;
  console.log(ok ? "OK" : "FAILED");
  process.exitCode = ok ? 0 : 1;
}

async function main() {
  const [mode, arg] = process.argv.slice(2);
  if (mode === "verify") {
    if (!arg) throw new Error("usage: npm run db:verify-backup -- <backup dir>");
    print(await verifyBackup(path.resolve(arg), new Date(), bucketStores()));
    return;
  }
  const config = getConfig();
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const target = path.resolve(arg ?? path.join(".data", "backups", stamp));
  const db = openDb(config.database.file, { migrate: false });
  try {
    print(await createBackup(db.$client, { databaseFile: config.database.file, contentDir: config.contentStore.dir, mediaDir: config.media.dir }, target, new Date(), bucketStores()));
  } finally {
    closeDb(db);
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 2;
});

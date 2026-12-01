import "server-only";

import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import Database from "better-sqlite3";

/**
 * Backup and restore check for the development / single-node deployment:
 * the SQLite file (online backup API, safe while the app is running), the
 * private content folder and the media folder. Once D-P1/D-P2 are decided,
 * the managed database and bucket have their own backups and this becomes
 * the restore *check* only.
 */

export type BackupPaths = { databaseFile: string; contentDir: string; mediaDir: string };

/**
 * Stores whose objects live in a bucket (CONTENT/MEDIA_STORE_DRIVER=s3, D-P1).
 * Their folders are not copied; the check asks the bucket instead.
 */
export type BucketStores = { content?: KeyChecker; media?: KeyChecker };
type KeyChecker = { exists(key: string): Promise<boolean> };

export type BackupReport = {
  dir: string;
  createdAt: string;
  integrity: string;
  tables: Record<string, number>;
  /** Content keys referenced by articles / revisions / versions that have no file. */
  missingContent: string[];
  /** Media keys in media_assets with no file. */
  missingMedia: string[];
  /** Where bodies / images were checked: the copied folder or the live bucket. */
  checked: { content: "copy" | "bucket"; media: "copy" | "bucket" };
};

const COUNTED_TABLES = ["users", "articles", "article_revisions", "content_versions", "media_assets", "subscriptions", "comments", "audit_log"];

/** Copies database + content + media into `targetDir` (created) and verifies the copy. */
export async function createBackup(
  source: Database.Database,
  paths: BackupPaths,
  targetDir: string,
  now = new Date(),
  buckets: BucketStores = {}
): Promise<BackupReport> {
  mkdirSync(targetDir, { recursive: true });
  const dbCopy = path.join(targetDir, "db.sqlite");
  await source.backup(dbCopy);
  for (const [name, dir, inBucket] of [
    ["content", paths.contentDir, buckets.content],
    ["media", paths.mediaDir, buckets.media],
  ] as const) {
    if (inBucket) continue;
    if (existsSync(dir)) cpSync(dir, path.join(targetDir, name), { recursive: true });
    else mkdirSync(path.join(targetDir, name), { recursive: true });
  }
  const report = await verifyBackup(targetDir, now, buckets);
  writeFileSync(path.join(targetDir, "manifest.json"), JSON.stringify(report, null, 2));
  return report;
}

/**
 * Restore drill: opens the copied database read-only, runs an integrity
 * check and confirms every referenced body / image is in the copy, or in
 * the bucket for stores kept in one.
 */
export async function verifyBackup(dir: string, now = new Date(), buckets: BucketStores = {}): Promise<BackupReport> {
  const db = new Database(path.join(dir, "db.sqlite"), { readonly: true, fileMustExist: true });
  try {
    const integrity = (db.pragma("integrity_check", { simple: true }) as string) ?? "unknown";
    const existing = new Set((db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((r) => r.name));
    const tables: Record<string, number> = {};
    for (const table of COUNTED_TABLES) {
      if (existing.has(table)) tables[table] = (db.prepare(`SELECT COUNT(*) AS n FROM "${table}"`).get() as { n: number }).n;
    }
    const contentKeys = (
      db
        .prepare(
          `SELECT content_key AS key FROM articles WHERE content_key IS NOT NULL
           UNION SELECT content_key FROM article_revisions WHERE content_key IS NOT NULL
           UNION SELECT key FROM content_versions`
        )
        .all() as { key: string }[]
    ).map((r) => r.key);
    const mediaKeys = (db.prepare("SELECT key FROM media_assets").all() as { key: string }[]).map((r) => r.key);
    const missing = async (root: "content" | "media", keys: string[]) => {
      const bucket = buckets[root];
      if (!bucket) return keys.filter((key) => !existsSync(path.join(dir, root, ...key.split("/"))));
      const absent: string[] = [];
      for (const key of keys) if (!(await bucket.exists(key))) absent.push(key);
      return absent;
    };
    return {
      dir,
      createdAt: now.toISOString(),
      integrity,
      tables,
      missingContent: await missing("content", contentKeys),
      missingMedia: await missing("media", mediaKeys),
      checked: { content: buckets.content ? "bucket" : "copy", media: buckets.media ? "bucket" : "copy" },
    };
  } finally {
    db.close();
  }
}

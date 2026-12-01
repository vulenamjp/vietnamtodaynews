import "server-only";

import { mkdirSync } from "node:fs";
import path from "node:path";

import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";

import { getConfig } from "@/server/config";
import * as schema from "@/server/db/schema";

/**
 * Database access layer (AC-50.02). Business code receives a `Db` and uses
 * the Drizzle query builder; nothing outside `src/server/db` opens SQLite
 * directly, so swapping the production database only touches this module.
 */
export type Db = BetterSQLite3Database<typeof schema> & { $client: Database.Database };

const migrationsFolder = path.join(process.cwd(), "drizzle");

/** Opens a database at `file` (`:memory:` for tests) and applies migrations. */
export function openDb(file: string, options: { migrate?: boolean } = {}): Db {
  if (file !== ":memory:") {
    mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  }
  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");

  const db = drizzle({ client: sqlite, schema });
  if (options.migrate !== false) {
    migrate(db, { migrationsFolder });
  }
  return db;
}

const globalForDb = globalThis as unknown as { __vtnDb?: Db };

/** Process-wide database handle (survives dev hot reloads). */
export function getDb(): Db {
  globalForDb.__vtnDb ??= openDb(getConfig().database.file);
  return globalForDb.__vtnDb;
}

/** Closes the underlying SQLite handle. */
export function closeDb(db: Db) {
  db.$client.close();
}

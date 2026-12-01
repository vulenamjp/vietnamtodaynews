import "server-only";

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { closeDb, openDb, type Db } from "@/server/db/client";

/** Fresh migrated in-memory database per test. */
export function createTestDb(): Db {
  return openDb(":memory:");
}

/** Temporary folder for content-store tests; call `cleanup` in afterEach. */
export function createTempDir(prefix = "vtn-test-") {
  const dir = mkdtempSync(path.join(tmpdir(), prefix));
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

export { closeDb };

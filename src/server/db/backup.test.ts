import { existsSync, rmSync } from "node:fs";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createBackup, verifyBackup } from "@/server/db/backup";
import { articleRow, makeArticle } from "@/server/testing/article-fixtures";
import { createHarness, type Harness } from "@/server/testing/test-context";

let h: Harness;
let paths: { databaseFile: string; contentDir: string; mediaDir: string };
let target: string;

beforeEach(async () => {
  h = await createHarness();
  paths = { databaseFile: ":memory:", contentDir: h.contentDir, mediaDir: path.join(path.dirname(h.contentDir), "media") };
  target = path.join(path.dirname(h.contentDir), "backup-1");
});
afterEach(() => h.close());

describe("database + content backup (restore drill)", () => {
  it("copies the database, every body and every image, and the copy verifies clean", async () => {
    await makeArticle(h, "reporter1@test.local", "backup-one", "published");
    const report = await createBackup(h.db.$client, paths, target, h.now);
    expect(report.integrity).toBe("ok");
    expect(report.tables.articles).toBe(1);
    expect(report.tables.content_versions).toBeGreaterThan(0);
    expect(report.tables.media_assets).toBeGreaterThan(0);
    expect(report.missingContent).toEqual([]);
    expect(report.missingMedia).toEqual([]);
  });

  it("reports body and image files missing from a damaged copy", async () => {
    await makeArticle(h, "reporter1@test.local", "backup-two", "draft");
    await createBackup(h.db.$client, paths, target, h.now);
    rmSync(path.join(target, "content"), { recursive: true, force: true });
    rmSync(path.join(target, "media"), { recursive: true, force: true });
    const report = await verifyBackup(target, h.now);
    expect(report.missingContent.length).toBeGreaterThan(0);
    expect(report.missingMedia.length).toBeGreaterThan(0);
  });

  it("with the stores in buckets (R2), copies only the database and checks every key against the bucket", async () => {
    const article = articleRow(h, await makeArticle(h, "reporter1@test.local", "backup-three", "published"));
    const buckets = { content: h.contentStore, media: h.mediaStore };
    const report = await createBackup(h.db.$client, paths, target, h.now, buckets);
    expect(report.checked).toEqual({ content: "bucket", media: "bucket" });
    expect(report.missingContent).toEqual([]);
    expect(report.missingMedia).toEqual([]);
    expect(existsSync(path.join(target, "content"))).toBe(false);
    expect(existsSync(path.join(target, "media"))).toBe(false);

    await h.contentStore.delete(article.contentKey!);
    expect((await verifyBackup(target, h.now, buckets)).missingContent).toEqual([article.contentKey]);
  });
});

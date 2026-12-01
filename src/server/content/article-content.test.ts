import { readdirSync } from "node:fs";
import path from "node:path";

import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { readArticleBody, saveArticleBody } from "@/server/content/article-content";
import type { Db } from "@/server/db/client";
import { articles, users } from "@/server/db/schema";
import { LocalContentStore, type ContentStore } from "@/server/storage/content-store";
import { closeDb, createTempDir, createTestDb } from "@/server/testing/test-db";

const SECRET = "test-signing-key-0123456789abcdef0123456789";

let db: Db;
let temp: ReturnType<typeof createTempDir>;
let store: LocalContentStore;

/** Article M1 from US-50: complete metadata, body in the store. */
function insertArticleM1() {
  db.insert(users).values({ id: "u-reporter1", email: "reporter1@test.local", passwordHash: "x", role: "reporter" }).run();
  db.insert(articles)
    .values({
      id: "a-m1",
      slug: "semiconductor-strategy",
      title: "ベトナム半導体戦略",
      categoryId: "cat-technology", // seeded by migration 0004
      topic: "半導体",
      sapo: "政府は新たな支援策を発表した。",
      coverImageUrl: "https://cdn.example/m1.jpg",
      coverImageAlt: "工場の内部",
      coverImageCaption: "ホーチミン市の工場",
      authorId: "u-reporter1",
      keywords: ["半導体", "投資"],
      readingTimeMinutes: 6,
    })
    .run();
}

const m1 = () => db.select().from(articles).where(eq(articles.id, "a-m1")).get()!;
const storedFiles = () => {
  const dir = path.join(temp.dir, "articles", "a-m1");
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
};

beforeEach(() => {
  db = createTestDb();
  temp = createTempDir();
  store = new LocalContentStore({ dir: temp.dir, baseUrl: "http://localhost:3000/dev-cdn", secret: SECRET, ttlSeconds: 300 });
  insertArticleM1();
});
afterEach(() => {
  closeDb(db);
  temp.cleanup();
});

const BODY = "<h2>見出し</h2><p>本文 BODY-MARKER の段落です。</p>";

describe("US-50 separate metadata and content", () => {
  it("AC-50.01 metadata in the DB, body in a file, DB keeps only the key", async () => {
    const { contentKey } = await saveArticleBody(db, store, { articleId: "a-m1", html: BODY });

    const row = m1();
    expect(row.contentKey).toBe(contentKey);
    expect(await store.exists(contentKey)).toBe(true);
    // No column of the article row contains the body text.
    expect(JSON.stringify(row)).not.toContain("BODY-MARKER");
    expect(row).toMatchObject({ title: "ベトナム半導体戦略", topic: "半導体", keywords: ["半導体", "投資"], readingTimeMinutes: 6 });
  });

  it("AC-50.01 the whole database holds no copy of the body", async () => {
    await saveArticleBody(db, store, { articleId: "a-m1", html: BODY });
    const sqlite = db.$client;
    const tables = sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[];
    for (const { name } of tables) {
      const rows = sqlite.prepare(`SELECT * FROM "${name}"`).all();
      expect(JSON.stringify(rows)).not.toContain("BODY-MARKER");
    }
  });

  it("AC-50.04 / AC-51.01 the body is sanitized on save and read back through the store", async () => {
    const { contentKey } = await saveArticleBody(db, store, {
      articleId: "a-m1",
      html: '<p onclick="x()">本文</p><script>alert(1)</script><a href="javascript:y()">z</a>',
    });
    const saved = await readArticleBody(store, contentKey);
    expect(saved).not.toMatch(/<script|onclick|javascript:/i);
    expect(saved).toContain("<p>本文</p>");
  });

  it("each save writes a new version and never overwrites the current file", async () => {
    const first = await saveArticleBody(db, store, { articleId: "a-m1", html: "<p>v1</p>" });
    const second = await saveArticleBody(db, store, { articleId: "a-m1", html: "<p>v2</p>" });

    expect(second.contentKey).not.toBe(first.contentKey);
    expect(await store.get(first.contentKey)).toBe("<p>v1</p>");
    expect(m1().contentKey).toBe(second.contentKey);
  });

  it("AC-50.05 DB write fails after the file write: no new metadata, new file removed", async () => {
    const before = await saveArticleBody(db, store, { articleId: "a-m1", html: "<p>before</p>" });

    await expect(
      saveArticleBody(db, store, {
        articleId: "a-m1",
        html: "<p>after</p>",
        updateMetadata: (tx) => {
          tx.update(articles).set({ title: "新しいタイトル" }).where(eq(articles.id, "a-m1")).run();
          throw new Error("forced DB failure");
        },
      })
    ).rejects.toThrow("forced DB failure");

    const row = m1();
    expect(row.contentKey).toBe(before.contentKey);
    expect(row.title).toBe("ベトナム半導体戦略");
    expect(await store.get(row.contentKey!)).toBe("<p>before</p>");
    expect(storedFiles()).toHaveLength(1);
  });

  it("AC-50.06 file write fails: metadata unchanged and the key never points at a missing file", async () => {
    const before = await saveArticleBody(db, store, { articleId: "a-m1", html: "<p>before</p>" });
    let metadataTouched = false;
    const failingStore: ContentStore = {
      put: async () => {
        throw new Error("forced file failure");
      },
      get: (key) => store.get(key),
      delete: (key) => store.delete(key),
      exists: (key) => store.exists(key),
    };

    await expect(
      saveArticleBody(db, failingStore, {
        articleId: "a-m1",
        html: "<p>after</p>",
        updateMetadata: () => {
          metadataTouched = true;
        },
      })
    ).rejects.toThrow("forced file failure");

    expect(metadataTouched).toBe(false);
    expect(m1().contentKey).toBe(before.contentKey);
    expect(await store.exists(before.contentKey)).toBe(true);
  });

  it("saving the body of an unknown article fails and leaves no orphan file", async () => {
    await expect(saveArticleBody(db, store, { articleId: "missing", html: "<p>x</p>" })).rejects.toThrow(/not found/);
    const leftovers = readdirSync(temp.dir, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
    expect(leftovers).toEqual([]);
  });
});

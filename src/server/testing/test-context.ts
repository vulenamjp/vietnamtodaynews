import "server-only";

import path from "node:path";

import { eq } from "drizzle-orm";

import { anonymous, type Actor } from "@/server/auth/actor";
import { loadConfig, type AppConfig } from "@/server/config";
import { makeContext, type ServiceContext } from "@/server/context";
import { categories, emailOutbox, topics, users } from "@/server/db/schema";
import { OutboxMailer } from "@/server/mail/mailer";
import { seedTestActors, type TestActorEmail } from "@/server/testing/fixtures";
import { LocalContentStore } from "@/server/storage/content-store";
import { LocalMediaStore } from "@/server/storage/media-store";
import { closeDb, createTempDir, createTestDb } from "@/server/testing/test-db";

/** A test harness: in-memory DB with the section-11 actors, a movable clock and the outbox mailer. */
export async function createHarness(options: { now?: Date; config?: Record<string, string> } = {}) {
  const db = createTestDb();
  let now = options.now ?? new Date("2026-11-30T03:00:00Z"); // 12:00 JST
  const config: AppConfig = loadConfig({ CONTENT_SIGNING_KEY: "x".repeat(32), ACCESS_MODE: "paid", ...options.config });
  const ids = await seedTestActors(db, { now });
  // TEST DATA: managed sub-topics used by the article suites (US-61, ASM-07).
  for (const { id: categoryId } of db.select({ id: categories.id }).from(categories).all()) {
    TEST_TOPICS.forEach((name, i) => db.insert(topics).values({ id: `top-${categoryId}-${i}`, categoryId, name, position: i + 1 }).run());
  }
  const temp = createTempDir();
  const contentStore = new LocalContentStore({
    dir: path.join(temp.dir, "content"),
    baseUrl: "http://localhost:3000/dev-cdn",
    secret: "x".repeat(32),
    ttlSeconds: 300,
    now: () => now,
  });
  const mediaStore = new LocalMediaStore({ dir: path.join(temp.dir, "media"), baseUrl: "/media" });

  const ctx = (extra: Partial<ServiceContext> = {}): ServiceContext =>
    makeContext({ db, now, mailer: new OutboxMailer(db, () => now), ip: "198.51.100.1", config, contentStore, mediaStore, ...extra });

  const userRow = (email: TestActorEmail | string) => {
    const id = ids.get(email as TestActorEmail);
    const row = id
      ? db.select().from(users).where(eq(users.id, id)).get()
      : db.select().from(users).where(eq(users.email, email)).get();
    if (!row) throw new Error(`No user ${email}`);
    return row;
  };

  /** An actor as the request layer would build it: fresh row from the DB. */
  const as = (email: TestActorEmail | string, sessionId: string | null = null): Actor => ({
    kind: "user",
    user: userRow(email),
    sessionId,
  });

  return {
    db,
    ids,
    config,
    ctx,
    as,
    anonymous,
    userRow,
    get now() {
      return now;
    },
    advance(ms: number) {
      now = new Date(now.getTime() + ms);
    },
    setNow(next: Date) {
      now = next;
    },
    mailTo: (to: string) => db.select().from(emailOutbox).where(eq(emailOutbox.to, to)).all(),
    /** Extracts the `token` query parameter from the latest mail to `to`. */
    lastLinkToken(to: string) {
      const mails = db.select().from(emailOutbox).where(eq(emailOutbox.to, to)).all();
      const text = mails.at(-1)?.text ?? "";
      const url = text.match(/https?:\/\/\S+/)?.[0];
      return url ? new URL(url).searchParams.get("token") : null;
    },
    contentStore,
    mediaStore,
    contentDir: path.join(temp.dir, "content"),
    close: () => {
      closeDb(db);
      temp.cleanup();
    },
  };
}

/** Sub-topics every category has in tests. */
export const TEST_TOPICS = ["交通", "半導体", "生成AI", "DX"] as const;

export type Harness = Awaited<ReturnType<typeof createHarness>>;

export const MINUTE = 60 * 1000;
export const DAY = 24 * 60 * MINUTE;

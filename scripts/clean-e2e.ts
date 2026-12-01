import "./load-env";

import { and, inArray, like } from "drizzle-orm";

import { purgeDeletedArticles } from "@/server/articles/purge";
import { getConfig } from "@/server/config";
import { closeDb, openDb } from "@/server/db/client";
import { articles, users } from "@/server/db/schema";
import { getContentStore, getMediaStore } from "@/server/storage";

/**
 * `npm run e2e:clean` — DEVELOPMENT ONLY. Removes the articles the browser
 * suites create (slug words `e2e-…`, written by the fixture accounts on
 * `@test.local`), so they stop filling the home page, rankings and category
 * lists. Uses the regular purge, so HTML versions, revisions, comments, views,
 * the search index and images no other article uses go with them.
 * `npm run e2e` runs it after a local run; E2E_KEEP_DATA=1 keeps the data.
 */
async function main() {
  const config = getConfig();
  if (config.env === "production") {
    console.error("Refusing to clean e2e data with NODE_ENV=production.");
    process.exitCode = 1;
    return;
  }
  const db = openDb(config.database.file);
  try {
    const fixtureAuthors = db.select({ id: users.id }).from(users).where(like(users.email, "%@test.local")).all().map((u) => u.id);
    const ids = fixtureAuthors.length
      ? db
          .select({ id: articles.id })
          .from(articles)
          .where(and(like(articles.slugBase, "e2e-%"), inArray(articles.authorId, fixtureAuthors)))
          .all()
          .map((a) => a.id)
      : [];
    if (!ids.length) {
      console.log("No e2e articles to remove.");
      return;
    }

    const now = new Date();
    const due = new Date(now.getTime() - 1000);
    db.update(articles)
      .set({ status: "deleted", deletedAt: due, purgeAfter: due, scheduledAt: null, updatedAt: now })
      .where(inArray(articles.id, ids))
      .run();

    const purged = await purgeDeletedArticles({ db, now, contentStore: getContentStore(), mediaStore: getMediaStore(), onlyIds: ids });
    console.log(`Removed ${purged} e2e article(s).`);
  } finally {
    closeDb(db);
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 2;
});

import "server-only";

import { articleHref } from "@/lib/routes";
import type { Db } from "@/server/db/client";
import { getConfig } from "@/server/config";
import { getRanking } from "@/server/ranking/ranking";

/** Data for the 24時間 / 週間 ranking panel (home: whole site, category page: that category). */
export function rankingPeriods(db: Db, categoryId?: string) {
  const ctx = { db, now: new Date(), config: getConfig() };
  const items = (period: "24h" | "week") =>
    getRanking(ctx, { period, categoryId }).map((r) => ({ href: articleHref(r.slug), title: r.title }));
  return {
    "24h": { label: "24時間", items: items("24h") },
    week: { label: "週間", items: items("week") },
  };
}

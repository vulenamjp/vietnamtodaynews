import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import { and, desc, eq, gte, isNotNull, isNull, lt } from "drizzle-orm";

import { recordAudit } from "@/server/audit/audit-log";
import { requireUser, toAuditActor, type Actor } from "@/server/auth/actor";
import { requireSigningKey, type AppConfig } from "@/server/config";
import type { ServiceContext } from "@/server/context";
import type { Db } from "@/server/db/client";
import { articles, categories, digestDeliveries, digestSubscriptions, users } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import type { Mailer, OutgoingMail } from "@/server/mail/mailer";
import { jstToday } from "@/server/plans/dates";
import { parseJstInput } from "@/lib/jst";
import { articleUrl } from "@/server/seo/article-seo";

/**
 * Daily news digest (US-67).
 *
 * - Opt-in from the account page; a verified email is required (AC-67.01).
 * - Sent once per subscriber per JST day, at or after DIGEST_SEND_HOUR_JST
 *   (07:00); a rerun the same day sends nothing (AC-67.02).
 * - Lists the articles first published in the 24 hours before today's send
 *   time: title, sapo and link only, never the body (AC-67.03).
 * - Every mail carries a signed unsubscribe link (no sign-in) and the
 *   List-Unsubscribe / List-Unsubscribe-Post headers (AC-67.04).
 */

// ---------------------------------------------------------------------------
// Subscription
// ---------------------------------------------------------------------------

export function isSubscribed(db: Pick<Db, "select">, userId: string): boolean {
  return Boolean(db.select({ u: digestSubscriptions.userId }).from(digestSubscriptions).where(eq(digestSubscriptions.userId, userId)).get());
}

export function setDigestSubscription(ctx: ServiceContext, actor: Actor, subscribed: boolean): void {
  const self = requireUser(ctx, actor, "digest.subscribe", { type: "user" });
  const target = { type: "user", id: self.user.id, label: self.user.email };
  if (subscribed && !self.user.emailVerifiedAt) {
    throw new AppError("validation", "ニュースレターを受け取るには、先にメールアドレスの確認を完了してください。", "email_not_verified");
  }
  ctx.db.transaction((tx) => {
    if (subscribed) tx.insert(digestSubscriptions).values({ userId: self.user.id, createdAt: ctx.now }).onConflictDoNothing().run();
    else tx.delete(digestSubscriptions).where(eq(digestSubscriptions.userId, self.user.id)).run();
    recordAudit(tx, { actor: toAuditActor(self), action: subscribed ? "digest.subscribe" : "digest.unsubscribe", target, result: "success", ip: ctx.ip, at: ctx.now });
  });
}

// ---------------------------------------------------------------------------
// Signed unsubscribe link (no expiry: it must work from any old email)
// ---------------------------------------------------------------------------

const sign = (config: AppConfig, userId: string) => createHmac("sha256", requireSigningKey(config)).update(`digest-unsubscribe:${userId}`).digest("base64url");

export function unsubscribeUrl(config: AppConfig, userId: string, path = "/digest/unsubscribe"): string {
  const url = new URL(path, config.appBaseUrl);
  url.searchParams.set("u", userId);
  url.searchParams.set("s", sign(config, userId));
  return url.toString();
}

export function verifyUnsubscribe(config: AppConfig, userId: string, signature: string): boolean {
  if (!userId || !signature) return false;
  const expected = Buffer.from(sign(config, userId));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** One-click unsubscribe from the email (AC-67.04). Always the same answer, valid or not. */
export function unsubscribeWithSignature(ctx: ServiceContext, userId: string, signature: string): boolean {
  if (!verifyUnsubscribe(ctx.config, userId, signature)) return false;
  ctx.db.transaction((tx) => {
    const removed = tx.delete(digestSubscriptions).where(eq(digestSubscriptions.userId, userId)).run().changes;
    if (removed) {
      recordAudit(tx, { actor: { kind: "anonymous", label: "unsubscribe-link" }, action: "digest.unsubscribe", target: { type: "user", id: userId }, result: "success", note: "via email link", ip: ctx.ip, at: ctx.now });
    }
  });
  return true;
}

// ---------------------------------------------------------------------------
// Sending
// ---------------------------------------------------------------------------

type Ctx = { db: Db; now: Date; mailer: Mailer; config: AppConfig };

const HOUR = 60 * 60 * 1000;

/** The articles of the digest for `day`: first published in the 24 h before the send time. */
export function digestArticles(ctx: Pick<Ctx, "db" | "config">, day: string) {
  const sendAt = sendTime(ctx.config, day);
  return ctx.db
    .select({ id: articles.id, slug: articles.slug, title: articles.title, sapo: articles.sapo, categoryName: categories.name })
    .from(articles)
    .leftJoin(categories, eq(categories.id, articles.categoryId))
    .where(and(eq(articles.status, "published"), gte(articles.originalPublishedAt, new Date(sendAt.getTime() - 24 * HOUR)), lt(articles.originalPublishedAt, sendAt)))
    .orderBy(desc(articles.originalPublishedAt))
    .limit(ctx.config.digest.maxItems)
    .all();
}

function sendTime(config: AppConfig, day: string): Date {
  return parseJstInput(`${day}T${String(config.digest.sendHourJst).padStart(2, "0")}:00`)!;
}

function digestMail(config: AppConfig, to: string, userId: string, day: string, items: ReturnType<typeof digestArticles>): OutgoingMail {
  const [, m, d] = day.split("-").map(Number);
  const lines = items.map((a, i) => `${i + 1}. ${a.categoryName ? `【${a.categoryName}】` : ""}${a.title}\n${a.sapo ? `${a.sapo}\n` : ""}${articleUrl(config.appBaseUrl, a.slug)}`);
  const unsubscribe = unsubscribeUrl(config, userId);
  return {
    to,
    subject: `【Vietnam Today】${m}月${d}日 朝のブリーフィング（${items.length}本）`,
    text: `おはようございます。過去24時間に公開された記事をお届けします。\n\n${lines.join("\n\n")}\n\n――――――――\n配信停止はこちら（ログイン不要）：\n${unsubscribe}\n配信設定はマイページからも変更できます。\nVietnam Today 電子版`,
    headers: {
      "List-Unsubscribe": `<${unsubscribeUrl(config, userId, "/api/digest/unsubscribe")}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}

/** Job: sends today's digest to every eligible subscriber who has not received it yet. */
export async function sendDailyDigest(ctx: Ctx): Promise<number> {
  const day = jstToday(ctx.now);
  if (ctx.now < sendTime(ctx.config, day)) return 0;
  const items = digestArticles(ctx, day);
  if (items.length === 0) return 0; // AC-67.05

  // Active, not deleted, verified (AC-67.06), not yet served today.
  const recipients = ctx.db
    .select({ userId: users.id, email: users.email })
    .from(digestSubscriptions)
    .innerJoin(users, eq(users.id, digestSubscriptions.userId))
    .leftJoin(digestDeliveries, and(eq(digestDeliveries.userId, users.id), eq(digestDeliveries.day, day)))
    .where(and(eq(users.status, "active"), isNull(users.deletedAt), isNotNull(users.emailVerifiedAt), isNull(digestDeliveries.userId)))
    .all();

  let sent = 0;
  for (const r of recipients) {
    try {
      await ctx.mailer.send({ ...digestMail(ctx.config, r.email, r.userId, day, items), category: "digest" });
    } catch (error) {
      recordAudit(ctx.db, {
        actor: { kind: "system", job: "daily-digest" },
        action: "notification.failed",
        target: { type: "user", id: r.userId, label: r.email },
        result: "denied",
        note: `digest: ${error instanceof Error ? error.message : String(error)}`.slice(0, 500),
        at: ctx.now,
      });
      continue; // retried on the next tick
    }
    ctx.db.insert(digestDeliveries).values({ userId: r.userId, day, articleCount: items.length, sentAt: ctx.now }).onConflictDoNothing().run();
    sent++;
  }
  return sent;
}

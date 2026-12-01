import "server-only";

import { createHash, randomBytes, randomUUID } from "node:crypto";

import { desc, eq } from "drizzle-orm";

import { recordAudit } from "@/server/audit/audit-log";
import { accountAdminRoles, requireRoles, toAuditActor, type Actor } from "@/server/auth/actor";
import type { ServiceContext } from "@/server/context";
import type { Db } from "@/server/db/client";
import { apiTokens, users, type ApiToken, type User } from "@/server/db/schema";
import { AppError } from "@/server/errors";

/**
 * Editor API tokens (US-74).
 *
 * - An admin issues a token to a **reporter** (only reporters may hold one).
 *   The plain token is returned once; the database keeps a SHA-256 of it.
 * - A token lives API_TOKEN_DAYS (default 90) and can be revoked at any time.
 * - A token only ever acts as its reporter, with exactly the reporter's
 *   rights: it stops working when the account is locked, deleted or no longer
 *   a reporter.
 */

export const TOKEN_PREFIX = "vtn_";
const LAST_USED_RESOLUTION_MS = 60 * 1000;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export type ApiTokenView = Pick<ApiToken, "id" | "name" | "prefix" | "createdAt" | "expiresAt" | "lastUsedAt" | "revokedAt"> & {
  state: "active" | "expired" | "revoked";
};

const view = (row: ApiToken, now: Date): ApiTokenView => ({
  id: row.id,
  name: row.name,
  prefix: row.prefix,
  createdAt: row.createdAt,
  expiresAt: row.expiresAt,
  lastUsedAt: row.lastUsedAt,
  revokedAt: row.revokedAt,
  state: row.revokedAt ? "revoked" : row.expiresAt <= now ? "expired" : "active",
});

function loadReporter(ctx: ServiceContext, userId: string): User {
  const user = ctx.db.select().from(users).where(eq(users.id, userId)).get();
  if (!user || user.deletedAt) throw new AppError("not_found", "ユーザーが見つかりません。");
  if (user.role !== "reporter") throw new AppError("conflict", "APIトークンは記者（reporter）のアカウントにのみ発行できます。", "not_reporter");
  if (user.status !== "active") throw new AppError("conflict", "ロック中のアカウントにはAPIトークンを発行できません。", "account_locked");
  return user;
}

export function issueApiToken(ctx: ServiceContext, actor: Actor, userId: string, rawName: string): { token: string; record: ApiTokenView } {
  const admin = requireRoles(ctx, actor, accountAdminRoles, "api_token.issue", { type: "user", id: userId });
  const name = rawName.trim();
  if (!name || name.length > 60) {
    throw new AppError("validation", "入力内容を確認してください。", "invalid_name", { name: "用途を1〜60文字で入力してください（例：Claude Code）。" });
  }
  const user = loadReporter(ctx, userId);

  const token = `${TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
  const row: ApiToken = {
    id: randomUUID(),
    userId: user.id,
    name,
    tokenHash: hashToken(token),
    prefix: token.slice(0, TOKEN_PREFIX.length + 6),
    createdAt: ctx.now,
    createdBy: admin.user.id,
    expiresAt: new Date(ctx.now.getTime() + ctx.config.editorApi.tokenDays * 24 * 60 * 60 * 1000),
    lastUsedAt: null,
    revokedAt: null,
    revokedBy: null,
  };
  ctx.db.transaction((tx) => {
    tx.insert(apiTokens).values(row).run();
    recordAudit(tx, {
      actor: toAuditActor(admin),
      action: "api_token.issue",
      target: { type: "user", id: user.id, label: user.email },
      result: "success",
      note: `${name} (${row.prefix}…), expires ${row.expiresAt.toISOString().slice(0, 10)}`,
      ip: ctx.ip,
      at: ctx.now,
    });
  });
  return { token, record: view(row, ctx.now) };
}

export function listApiTokens(ctx: ServiceContext, actor: Actor, userId: string): ApiTokenView[] {
  requireRoles(ctx, actor, accountAdminRoles, "api_token.list", { type: "user", id: userId });
  return ctx.db
    .select()
    .from(apiTokens)
    .where(eq(apiTokens.userId, userId))
    .orderBy(desc(apiTokens.createdAt))
    .all()
    .map((row) => view(row, ctx.now));
}

export function revokeApiToken(ctx: ServiceContext, actor: Actor, tokenId: string): void {
  const admin = requireRoles(ctx, actor, accountAdminRoles, "api_token.revoke", { type: "api_token", id: tokenId });
  const row = ctx.db.select().from(apiTokens).where(eq(apiTokens.id, tokenId)).get();
  if (!row) throw new AppError("not_found", "トークンが見つかりません。");
  if (row.revokedAt) return;
  const owner = ctx.db.select({ email: users.email }).from(users).where(eq(users.id, row.userId)).get();
  ctx.db.transaction((tx) => {
    tx.update(apiTokens).set({ revokedAt: ctx.now, revokedBy: admin.user.id }).where(eq(apiTokens.id, tokenId)).run();
    recordAudit(tx, {
      actor: toAuditActor(admin),
      action: "api_token.revoke",
      target: { type: "user", id: row.userId, label: owner?.email ?? null },
      result: "success",
      note: `${row.name} (${row.prefix}…)`,
      ip: ctx.ip,
      at: ctx.now,
    });
  });
}

/**
 * The reporter behind a bearer token, or null. A token is valid while it is
 * neither revoked nor expired and its account is an active, undeleted reporter.
 */
export function resolveApiToken(db: Db, token: string | null | undefined, now: Date): { user: User; token: ApiToken } | null {
  if (!token || !token.startsWith(TOKEN_PREFIX)) return null;
  const row = db
    .select({ token: apiTokens, user: users })
    .from(apiTokens)
    .innerJoin(users, eq(users.id, apiTokens.userId))
    .where(eq(apiTokens.tokenHash, hashToken(token)))
    .get();
  if (!row || row.token.revokedAt || row.token.expiresAt <= now) return null;
  if (row.user.deletedAt || row.user.status !== "active" || row.user.role !== "reporter") return null;
  if (!row.token.lastUsedAt || now.getTime() - row.token.lastUsedAt.getTime() > LAST_USED_RESOLUTION_MS) {
    db.update(apiTokens).set({ lastUsedAt: now }).where(eq(apiTokens.id, row.token.id)).run();
  }
  return row;
}

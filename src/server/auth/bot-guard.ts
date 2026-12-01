import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import { requireSigningKey, type AppConfig } from "@/server/config";

/**
 * Invisible checks on the registration form, no CAPTCHA:
 *
 * - Honeypot: a field people never see (`HONEYPOT_FIELD`). Simple bots fill
 *   every input; a filled one means a bot.
 * - Time trap: the page embeds a signed "shown at" stamp (`FORM_TOKEN_FIELD`).
 *   A form sent back sooner than REGISTER_MIN_FILL_SECONDS was not typed by
 *   a person. The signature stops a bot from back-dating the stamp; a stamp
 *   older than a day asks the reader to reload.
 */

export const HONEYPOT_FIELD = "leave_blank";
export const FORM_TOKEN_FIELD = "form_token";

const MAX_AGE_MS = 24 * 60 * 60 * 1000;

const sign = (config: AppConfig, issuedAt: string) =>
  createHmac("sha256", requireSigningKey(config)).update(`register-form:${issuedAt}`).digest("base64url");

/** The stamp the registration page renders into the form. */
export function issueFormToken(config: AppConfig, now: Date): string {
  const issuedAt = String(now.getTime());
  return `${issuedAt}.${sign(config, issuedAt)}`;
}

export type BotCheck = { ok: true } | { ok: false; reason: "honeypot" | "token" | "too_fast" };

export function checkRegistrationForm(config: AppConfig, now: Date, fields: { honeypot: string; token: string }): BotCheck {
  if (fields.honeypot.trim() !== "") return { ok: false, reason: "honeypot" };

  const [issuedAt, signature] = fields.token.split(".");
  if (!issuedAt || !signature || !/^\d+$/.test(issuedAt)) return { ok: false, reason: "token" };
  const expected = Buffer.from(sign(config, issuedAt));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return { ok: false, reason: "token" };

  const age = now.getTime() - Number(issuedAt);
  if (age < 0 || age > MAX_AGE_MS) return { ok: false, reason: "token" };
  if (age < config.auth.registerMinFillSeconds * 1000) return { ok: false, reason: "too_fast" };
  return { ok: true };
}

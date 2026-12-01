import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * HMAC signatures for content URLs (US-53). The real CDN adapter uses the
 * vendor's presigned URLs; the development store uses this scheme so the
 * 403 / expiry behaviour can be tested locally (AC-53.09).
 *
 * URL shape: `<baseUrl>/<key>?exp=<unix seconds>&sig=<base64url HMAC>`.
 */

export type SignatureCheck = { ok: true } | { ok: false; reason: "missing" | "malformed" | "invalid" | "expired" };

function signature(secret: string, key: string, expiresAt: number): string {
  return createHmac("sha256", secret).update(`${key}\n${expiresAt}`).digest("base64url");
}

/** Validates the object key so nothing can escape the bucket folder. */
export function assertValidContentKey(key: string): void {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*(\/[A-Za-z0-9][A-Za-z0-9._-]*)*$/.test(key) || key.includes("..")) {
    throw new Error(`Invalid content key: ${JSON.stringify(key)}`);
  }
}

export function createSignedUrl(options: {
  baseUrl: string;
  key: string;
  secret: string;
  ttlSeconds: number;
  now?: Date;
}): { url: string; expiresAt: Date } {
  assertValidContentKey(options.key);
  const nowSeconds = Math.floor((options.now ?? new Date()).getTime() / 1000);
  const exp = nowSeconds + options.ttlSeconds;
  const sig = signature(options.secret, options.key, exp);
  const encodedKey = options.key.split("/").map(encodeURIComponent).join("/");
  return { url: `${options.baseUrl}/${encodedKey}?exp=${exp}&sig=${sig}`, expiresAt: new Date(exp * 1000) };
}

export function verifySignature(options: {
  key: string;
  exp: string | null | undefined;
  sig: string | null | undefined;
  secret: string;
  now?: Date;
}): SignatureCheck {
  const { exp, sig } = options;
  if (!exp || !sig) return { ok: false, reason: "missing" };
  if (!/^\d{1,12}$/.test(exp)) return { ok: false, reason: "malformed" };

  const expected = Buffer.from(signature(options.secret, options.key, Number(exp)));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return { ok: false, reason: "invalid" };

  const nowSeconds = Math.floor((options.now ?? new Date()).getTime() / 1000);
  // A URL is usable up to and including its expiry second.
  if (nowSeconds > Number(exp)) return { ok: false, reason: "expired" };
  return { ok: true };
}

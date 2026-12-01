import "server-only";

import { createHash, randomBytes } from "node:crypto";

/** 256-bit random token for cookies and email links. */
export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Only hashes are stored, so a database leak does not expose usable tokens. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("base64url");
}

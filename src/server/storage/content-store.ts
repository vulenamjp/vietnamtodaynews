import "server-only";

import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

import { assertValidContentKey, createSignedUrl, verifySignature, type SignatureCheck } from "@/server/storage/signing";

/**
 * The single storage service for article bodies (AC-50.03, AC-50.04).
 *
 * Every adapter exposes put/get/delete by key. `get` is server-only: it
 * issues a short-lived signed URL and reads the private object through it
 * (AC-53.02, AC-53.05). Signed URLs are internal values and are never
 * returned to callers, so they cannot reach a client (AC-53.04).
 */
export interface ContentStore {
  put(key: string, html: string): Promise<void>;
  get(key: string): Promise<string>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
}

export class ContentNotFoundError extends Error {
  constructor(readonly key: string) {
    super(`Content not found: ${key}`);
    this.name = "ContentNotFoundError";
  }
}

export class ContentAccessDeniedError extends Error {
  constructor(
    readonly key: string,
    readonly reason: Exclude<SignatureCheck, { ok: true }>["reason"]
  ) {
    super(`Content access denied (${reason}): ${key}`);
    this.name = "ContentAccessDeniedError";
  }
}

/** Hooks for access/signing logs (AC-50.04, AC-53.06). */
export type ContentStoreObserver = {
  onSign?: (event: { key: string; expiresAt: Date }) => void;
  onAccess?: (event: { op: "put" | "get" | "delete"; key: string }) => void;
};

export type LocalContentStoreOptions = {
  /** Folder that plays the role of the private bucket. */
  dir: string;
  /** Public base URL the signed URLs point at (the dev CDN route). */
  baseUrl: string;
  secret: string;
  ttlSeconds: number;
  observer?: ContentStoreObserver;
  /** Injected clock for expiry tests. */
  now?: () => Date;
};

export type SignedReadResult =
  | { status: 200; html: string }
  | { status: 403; reason: Exclude<SignatureCheck, { ok: true }>["reason"] }
  | { status: 404 };

/**
 * Development adapter: a local folder behind the same signed-URL contract as
 * the real private bucket (AC-53.09).
 */
export class LocalContentStore implements ContentStore {
  private readonly root: string;

  constructor(private readonly options: LocalContentStoreOptions) {
    this.root = path.resolve(options.dir);
  }

  private now() {
    return this.options.now?.() ?? new Date();
  }

  private filePath(key: string) {
    assertValidContentKey(key);
    const file = path.resolve(this.root, ...key.split("/"));
    if (!file.startsWith(this.root + path.sep)) throw new Error(`Invalid content key: ${key}`);
    return file;
  }

  async put(key: string, html: string): Promise<void> {
    const file = this.filePath(key);
    await mkdir(path.dirname(file), { recursive: true });
    // Write-then-rename so readers never see a half-written file.
    const tmp = `${file}.${randomUUID()}.tmp`;
    await writeFile(tmp, html, "utf8");
    await rename(tmp, file);
    this.options.observer?.onAccess?.({ op: "put", key });
  }

  async get(key: string): Promise<string> {
    const url = this.signUrl(key);
    const result = await this.readSigned(url);
    if (result.status === 404) throw new ContentNotFoundError(key);
    if (result.status === 403) throw new ContentAccessDeniedError(key, result.reason);
    this.options.observer?.onAccess?.({ op: "get", key });
    return result.html;
  }

  async delete(key: string): Promise<void> {
    await rm(this.filePath(key), { force: true });
    this.options.observer?.onAccess?.({ op: "delete", key });
  }

  async exists(key: string): Promise<boolean> {
    try {
      return (await stat(this.filePath(key))).isFile();
    } catch {
      return false;
    }
  }

  /** Issues a signed URL. Internal to the server; exposed for the dev CDN route and tests. */
  signUrl(key: string): string {
    const { url, expiresAt } = createSignedUrl({
      baseUrl: this.options.baseUrl,
      key,
      secret: this.options.secret,
      ttlSeconds: this.options.ttlSeconds,
      now: this.now(),
    });
    this.options.observer?.onSign?.({ key, expiresAt });
    return url;
  }

  /** Resolves a full signed URL the way the bucket would. */
  async readSigned(url: string): Promise<SignedReadResult> {
    const parsed = new URL(url);
    const base = new URL(this.options.baseUrl);
    if (parsed.origin !== base.origin || !parsed.pathname.startsWith(`${base.pathname}/`)) {
      return { status: 403, reason: "invalid" };
    }
    const key = parsed.pathname.slice(base.pathname.length + 1).split("/").map(decodeURIComponent).join("/");
    return this.readByKey(key, parsed.searchParams.get("exp"), parsed.searchParams.get("sig"));
  }

  /** Bucket-side check: no/invalid/expired signature → 403, unknown key → 404 (AC-53.01, AC-53.07). */
  async readByKey(key: string, exp: string | null, sig: string | null): Promise<SignedReadResult> {
    try {
      assertValidContentKey(key);
    } catch {
      return { status: 403, reason: "malformed" };
    }
    const check = verifySignature({ key, exp, sig, secret: this.options.secret, now: this.now() });
    if (!check.ok) return { status: 403, reason: check.reason };
    try {
      return { status: 200, html: await readFile(this.filePath(key), "utf8") };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return { status: 404 };
      throw error;
    }
  }
}

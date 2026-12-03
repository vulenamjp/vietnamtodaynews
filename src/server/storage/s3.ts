import "server-only";

import { AwsClient } from "aws4fetch";

import {
  ContentAccessDeniedError,
  ContentNotFoundError,
  type ContentStore,
  type ContentStoreObserver,
} from "@/server/storage/content-store";
import { keyFromPublicUrl, mediaKeyFor, type ImageType, type MediaStore } from "@/server/storage/media-store";
import { assertValidContentKey } from "@/server/storage/signing";

/**
 * S3-compatible object storage (decision D-P1: Cloudflare R2). The same code
 * works for Backblaze B2, AWS S3 or MinIO; only the endpoint and keys change.
 *
 * Requests are signed with AWS Signature V4 (aws4fetch). Path-style URLs:
 * `<endpoint>/<bucket>/<key>`.
 */

export type S3BucketOptions = {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  /** Injected for tests. */
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  now?: () => Date;
};

/** Thrown for unexpected bucket answers. Carries the status only, never the response body. */
export class StorageRequestError extends Error {
  constructor(
    readonly op: string,
    readonly key: string,
    readonly status: number
  ) {
    super(`Storage ${op} failed for ${key}: HTTP ${status}`);
    this.name = "StorageRequestError";
  }
}

const amzDate = (date: Date) => date.toISOString().replace(/[:-]|\.\d{3}/g, "");

export class S3Bucket {
  private readonly client: AwsClient;

  constructor(private readonly options: S3BucketOptions) {
    this.client = new AwsClient({
      accessKeyId: options.accessKeyId,
      secretAccessKey: options.secretAccessKey,
      service: "s3",
      region: options.region,
    });
  }

  get name() {
    return this.options.bucket;
  }

  private now() {
    return this.options.now?.() ?? new Date();
  }

  /**
   * Always a URL plus init, never a Request: Next.js's patched fetch rebuilds a
   * Request input from its body stream, which drops Content-Length, and R2
   * refuses such a PUT above ~64 KB with 411 MissingContentLength.
   */
  private send(url: string, init: RequestInit) {
    return (this.options.fetch ?? fetch)(url, init);
  }

  /** Keys are validated (letters, digits, . _ - and /), so they need no encoding. */
  objectUrl(key: string): string {
    assertValidContentKey(key);
    return `${this.options.endpoint.replace(/\/+$/, "")}/${this.options.bucket}/${key}`;
  }

  /** A request signed in the Authorization header. */
  async request(method: "GET" | "PUT" | "HEAD" | "DELETE", key: string, init: { body?: string | Uint8Array; headers?: Record<string, string> } = {}) {
    const body = init.body as BodyInit | undefined;
    const signed = await this.client.sign(this.objectUrl(key), { method, body, headers: init.headers, aws: { datetime: amzDate(this.now()) } });
    // Send the body we hold (string or bytes, so its length is known), not signed.body (a stream).
    return this.send(signed.url, { method, headers: signed.headers, body });
  }

  /** A presigned GET URL valid for `ttlSeconds` (query-string signature). */
  async presignGet(key: string, ttlSeconds: number): Promise<{ url: string; expiresAt: Date }> {
    const now = this.now();
    const url = new URL(this.objectUrl(key));
    url.searchParams.set("X-Amz-Expires", String(ttlSeconds));
    const signed = await this.client.sign(url.toString(), { method: "GET", aws: { signQuery: true, datetime: amzDate(now) } });
    return { url: signed.url, expiresAt: new Date(now.getTime() + ttlSeconds * 1000) };
  }

  /** Fetches a presigned URL (no extra credentials attached). */
  fetchUrl(url: string) {
    return this.send(url, { method: "GET" });
  }

  async exists(key: string): Promise<boolean> {
    const response = await this.request("HEAD", key);
    if (response.status === 404) return false;
    if (response.ok) return true;
    throw new StorageRequestError("head", key, response.status);
  }

  async delete(key: string): Promise<void> {
    const response = await this.request("DELETE", key);
    // Deleting a missing object is not an error (same as the local store).
    if (!response.ok && response.status !== 404) throw new StorageRequestError("delete", key, response.status);
  }
}

/**
 * Article bodies in a **private** bucket (US-53). `get` presigns a GET URL
 * that lives `ttlSeconds` (default 300) and reads through it in-process; the
 * URL never leaves this method, so it cannot reach a client (AC-53.04/05).
 */
export class S3ContentStore implements ContentStore {
  constructor(
    private readonly options: { bucket: S3Bucket; ttlSeconds: number; observer?: ContentStoreObserver }
  ) {}

  async put(key: string, html: string): Promise<void> {
    const response = await this.options.bucket.request("PUT", key, {
      body: html,
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store" },
    });
    if (!response.ok) throw new StorageRequestError("put", key, response.status);
    this.options.observer?.onAccess?.({ op: "put", key });
  }

  async get(key: string): Promise<string> {
    const { url, expiresAt } = await this.options.bucket.presignGet(key, this.options.ttlSeconds);
    this.options.observer?.onSign?.({ key, expiresAt });
    const response = await this.options.bucket.fetchUrl(url);
    if (response.status === 404) throw new ContentNotFoundError(key);
    if (response.status === 403) throw new ContentAccessDeniedError(key, "invalid");
    if (!response.ok) throw new StorageRequestError("get", key, response.status);
    const html = await response.text();
    this.options.observer?.onAccess?.({ op: "get", key });
    return html;
  }

  async delete(key: string): Promise<void> {
    await this.options.bucket.delete(key);
    this.options.observer?.onAccess?.({ op: "delete", key });
  }

  exists(key: string): Promise<boolean> {
    return this.options.bucket.exists(key);
  }
}

/**
 * Images in a **public** bucket (DEC-22). Uploads go through the S3 API;
 * readers load them from `baseUrl` (the bucket's custom domain on the CDN).
 * URLs under the old `/media` prefix are still recognised, and the /media
 * route reads from the bucket, so content written before the switch keeps working.
 */
export class S3MediaStore implements MediaStore {
  constructor(private readonly options: { bucket: S3Bucket; baseUrl: string; legacyBaseUrls?: string[] }) {}

  async put(bytes: Uint8Array, contentType: ImageType): Promise<string> {
    const key = mediaKeyFor(bytes, contentType);
    if (await this.exists(key)) return key;
    const response = await this.options.bucket.request("PUT", key, {
      body: bytes,
      headers: { "content-type": contentType, "cache-control": "public, max-age=31536000, immutable" },
    });
    if (!response.ok) throw new StorageRequestError("put", key, response.status);
    return key;
  }

  async read(key: string): Promise<Uint8Array | null> {
    const response = await this.options.bucket.request("GET", key);
    if (response.status === 404) return null;
    if (!response.ok) throw new StorageRequestError("get", key, response.status);
    return new Uint8Array(await response.arrayBuffer());
  }

  delete(key: string): Promise<void> {
    return this.options.bucket.delete(key);
  }

  exists(key: string): Promise<boolean> {
    return this.options.bucket.exists(key);
  }

  urlFor(key: string): string {
    return `${this.options.baseUrl}/${key}`;
  }

  keyFromUrl(url: string): string | null {
    return keyFromPublicUrl(url, [this.options.baseUrl, ...(this.options.legacyBaseUrls ?? [])]);
  }
}

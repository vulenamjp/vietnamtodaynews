import "./load-env";

import { getConfig } from "@/server/config";
import { getContentStore, getMediaStore, s3Bucket } from "@/server/storage";
import { mediaKeyFor } from "@/server/storage/media-store";

/**
 * `npm run check:storage` — checks the real buckets (CONTENT_STORE_DRIVER /
 * MEDIA_STORE_DRIVER=s3, Cloudflare R2) with the configured credentials:
 *
 * - private bucket: write, read through a presigned URL, and the bucket refuses
 *   the same object without a signature or with an altered expiry (AC-53.01);
 * - public bucket: an uploaded image is readable at MEDIA_BASE_URL without a
 *   signature, with the long cache header.
 *
 * Test objects are deleted afterwards. Exit code 1 on any failure.
 */

let failed = 0;
function report(ok: boolean, name: string, detail: string) {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}: ${detail}`);
}

// 1×1 transparent PNG.
const PNG = Uint8Array.from(
  Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64")
);

async function checkContent() {
  const config = getConfig();
  const store = getContentStore();
  const bucket = s3Bucket(config, config.s3.contentBucket!);
  const key = `smoke/check-storage-${Date.now()}.html`;
  const html = "<p>storage smoke LOCKED-MARKER</p>";
  try {
    await store.put(key, html);
    report((await store.get(key)) === html, "private bucket: read through a presigned URL", "body matches");

    const plain = await fetch(bucket.objectUrl(key));
    const plainBody = await plain.text();
    report(!plain.ok && !plainBody.includes("LOCKED-MARKER"), "private bucket: no signature", `HTTP ${plain.status} (expected 400/403)`);

    const { url } = await bucket.presignGet(key, 60);
    const extended = await fetch(url.replace(/X-Amz-Expires=\d+/, "X-Amz-Expires=604800"));
    const extendedBody = await extended.text();
    report(!extended.ok && !extendedBody.includes("LOCKED-MARKER"), "private bucket: altered expiry", `HTTP ${extended.status} (expected 403)`);
  } finally {
    await store.delete(key).catch(() => undefined);
  }
  report(!(await store.exists(key)), "private bucket: delete", "object gone");
}

async function checkMedia() {
  const store = getMediaStore();
  // Keys are content hashes: if an article already uses these exact bytes, keep the object.
  const existedBefore = await store.exists(mediaKeyFor(PNG, "image/png"));
  const key = await store.put(PNG, "image/png");
  const url = store.urlFor(key);
  const response = await fetch(url);
  const bytes = new Uint8Array(await response.arrayBuffer());
  report(
    response.ok && bytes.length === PNG.length,
    "public bucket: image readable without signature",
    `${url} → HTTP ${response.status}, content-type=${response.headers.get("content-type")}, cache-control=${response.headers.get("cache-control")}`
  );
  if (!existedBefore) await store.delete(key);
}

async function main() {
  const config = getConfig();
  if (config.contentStore.driver !== "s3" && config.media.driver !== "s3") {
    console.error("Neither CONTENT_STORE_DRIVER nor MEDIA_STORE_DRIVER is s3; nothing to check.");
    process.exitCode = 1;
    return;
  }
  if (config.contentStore.driver === "s3") await checkContent();
  if (config.media.driver === "s3") await checkMedia();
  process.exitCode = failed ? 1 : 0;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 2;
});

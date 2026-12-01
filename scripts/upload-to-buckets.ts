import "./load-env";

import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { getConfig } from "@/server/config";
import { s3Bucket } from "@/server/storage";
import { contentTypeForKey } from "@/server/storage/media-store";
import { StorageRequestError } from "@/server/storage/s3";

/**
 * `npm run storage:upload-local` — copies the local folders into the R2
 * buckets once, when switching a database that already has articles from the
 * local drivers to s3 (D-P1). Objects already in the bucket are skipped, so
 * the script can be re-run. Run `npm run db:verify-backup` afterwards to
 * confirm every referenced key is in the buckets.
 *
 * Image URLs saved as `/media/...` keep working: the media store still
 * recognises them and the /media route reads from the bucket.
 */

function* filesUnder(root: string, dir = root): Generator<string> {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) yield* filesUnder(root, full);
    else if (!entry.endsWith(".tmp")) yield path.relative(root, full).split(path.sep).join("/");
  }
}

async function upload(label: string, dir: string, bucketName: string | undefined, contentType: (key: string) => string, cacheControl: string) {
  if (!bucketName) return;
  const bucket = s3Bucket(getConfig(), bucketName);
  let uploaded = 0;
  let skipped = 0;
  for (const key of filesUnder(path.resolve(dir))) {
    if (await bucket.exists(key)) {
      skipped++;
      continue;
    }
    const response = await bucket.request("PUT", key, {
      body: new Uint8Array(readFileSync(path.join(dir, ...key.split("/")))),
      headers: { "content-type": contentType(key), "cache-control": cacheControl },
    });
    if (!response.ok) throw new StorageRequestError("put", key, response.status);
    uploaded++;
  }
  console.log(`${label}: ${uploaded} uploaded, ${skipped} already in "${bucketName}"`);
}

async function main() {
  const config = getConfig();
  if (config.contentStore.driver === "s3") {
    await upload("article bodies", config.contentStore.dir, config.s3.contentBucket, () => "text/html; charset=utf-8", "private, no-store");
  }
  if (config.media.driver === "s3") {
    await upload("images", config.media.dir, config.s3.mediaBucket, (key) => contentTypeForKey(key) ?? "application/octet-stream", "public, max-age=31536000, immutable");
  }
  if (config.contentStore.driver !== "s3" && config.media.driver !== "s3") console.log("Neither driver is s3; nothing to upload.");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 2;
});

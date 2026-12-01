import "server-only";

import { getConfig, requireSigningKey, type AppConfig } from "@/server/config";
import { LocalContentStore, type ContentStore } from "@/server/storage/content-store";
import { LocalMediaStore, type MediaStore } from "@/server/storage/media-store";
import { S3Bucket, S3ContentStore, S3MediaStore } from "@/server/storage/s3";

/**
 * Returns the configured stores. Business code depends on the `ContentStore`
 * / `MediaStore` interfaces only; switching between the local folders and the
 * S3-compatible buckets (Cloudflare R2, D-P1) is a config change (AC-50.03).
 */

export function s3Bucket(config: AppConfig, bucket: string): S3Bucket {
  const { endpoint, region, accessKeyId, secretAccessKey } = config.s3;
  if (!endpoint || !accessKeyId || !secretAccessKey) throw new Error("S3_ENDPOINT / S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY are not set");
  return new S3Bucket({ endpoint, region, accessKeyId, secretAccessKey, bucket });
}

let content: ContentStore | undefined;

export function getContentStore(): ContentStore {
  const config = getConfig();
  if (config.contentStore.driver === "local") return getLocalContentStore();
  content ??= new S3ContentStore({
    bucket: s3Bucket(config, config.s3.contentBucket!),
    ttlSeconds: config.contentStore.signedUrlTtlSeconds,
  });
  return content;
}

let media: MediaStore | undefined;

/** Public image store: local folder served by /media, or the public image bucket. */
export function getMediaStore(): MediaStore {
  const config = getConfig();
  media ??=
    config.media.driver === "s3"
      ? new S3MediaStore({ bucket: s3Bucket(config, config.s3.mediaBucket!), baseUrl: config.media.baseUrl, legacyBaseUrls: ["/media"] })
      : new LocalMediaStore({ dir: config.media.dir, baseUrl: config.media.baseUrl });
  return media;
}

let local: LocalContentStore | undefined;

/** The dev adapter itself, needed by the dev CDN route to verify signatures. */
export function getLocalContentStore(): LocalContentStore {
  const config = getConfig();
  local ??= new LocalContentStore({
    dir: config.contentStore.dir,
    baseUrl: config.contentStore.baseUrl,
    secret: requireSigningKey(config),
    ttlSeconds: config.contentStore.signedUrlTtlSeconds,
  });
  return local;
}

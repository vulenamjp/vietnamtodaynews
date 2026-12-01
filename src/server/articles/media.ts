import "server-only";

import { recordAudit } from "@/server/audit/audit-log";
import { requireRoles, toAuditActor, type Actor } from "@/server/auth/actor";
import { authorRoles } from "@/server/articles/access";
import { mediaStoreOf, type ServiceContext } from "@/server/context";
import { mediaAssets } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { sniffImageType } from "@/server/storage/media-store";

/**
 * Image upload for cover and in-article images. Images are public
 * (DEC-22); the type is detected from the bytes, not the declared MIME type.
 */
export async function uploadImage(ctx: ServiceContext, actor: Actor, bytes: Uint8Array): Promise<{ key: string; url: string }> {
  const author = requireRoles(ctx, actor, authorRoles, "media.upload", { type: "media" });
  if (bytes.byteLength === 0) throw new AppError("validation", "画像ファイルを選択してください。", "empty_file");
  if (bytes.byteLength > ctx.config.media.maxBytes) {
    throw new AppError("validation", `画像は${Math.floor(ctx.config.media.maxBytes / 1024 / 1024)}MB以下にしてください。`, "too_large");
  }
  const type = sniffImageType(bytes);
  if (!type) throw new AppError("validation", "JPEG・PNG・WebP・GIF の画像のみアップロードできます。", "unsupported_type");

  const store = mediaStoreOf(ctx);
  const key = await store.put(bytes, type);
  ctx.db
    .insert(mediaAssets)
    .values({ key, contentType: type, size: bytes.byteLength, uploadedBy: author.user.id, createdAt: ctx.now })
    .onConflictDoNothing()
    .run();
  recordAudit(ctx.db, { actor: toAuditActor(author), action: "media.upload", target: { type: "media", id: key }, result: "success", ip: ctx.ip, at: ctx.now });
  return { key, url: store.urlFor(key) };
}

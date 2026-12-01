import "server-only";

import { getConfig, type AppConfig } from "@/server/config";
import type { Db } from "@/server/db/client";
import type { Mailer } from "@/server/mail/mailer";
import { getContentStore, getMediaStore } from "@/server/storage";
import type { ContentStore } from "@/server/storage/content-store";
import type { MediaStore } from "@/server/storage/media-store";

/**
 * Everything a service needs from the outside world. Injected so tests can
 * use an in-memory DB, a fixed clock, temp-folder stores and the outbox mailer.
 */
export type ServiceContext = {
  db: Db;
  now: Date;
  mailer: Mailer;
  config: AppConfig;
  /** Client IP, for throttling and the audit trail. */
  ip?: string | null;
  userAgent?: string | null;
  /** Private article-body store; defaults to the configured one. */
  contentStore?: ContentStore;
  /** Public image store; defaults to the configured one. */
  mediaStore?: MediaStore;
};

export function makeContext(parts: Omit<ServiceContext, "config"> & { config?: AppConfig }): ServiceContext {
  return { ...parts, config: parts.config ?? getConfig() };
}

export const contentStoreOf = (ctx: Pick<ServiceContext, "contentStore">) => ctx.contentStore ?? getContentStore();
export const mediaStoreOf = (ctx: Pick<ServiceContext, "mediaStore">) => ctx.mediaStore ?? getMediaStore();

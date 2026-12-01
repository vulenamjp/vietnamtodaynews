import { sql } from "drizzle-orm";
import { index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

/**
 * Database schema (metadata only — article bodies live in the content store,
 * the DB keeps only their key; US-50).
 *
 * Phase 0 creates the tables the foundations need: users (for the seed),
 * the append-only audit log, and the article metadata shell used by the
 * storage-consistency layer. Later phases extend this file.
 */

export const roles = ["system-admin", "admin", "reviewer", "reporter", "member"] as const;
export type Role = (typeof roles)[number];

export const editorialRoles = ["system-admin", "admin", "reviewer", "reporter"] as const satisfies readonly Role[];

export const userStatuses = ["active", "locked"] as const;
export type UserStatus = (typeof userStatuses)[number];

export const articleStatuses = [
  "draft",
  "in_review",
  "approved",
  "scheduled",
  "published",
  "unpublished",
  "deleted",
] as const;
export type ArticleStatus = (typeof articleStatuses)[number];

const timestamp = (name: string) => integer(name, { mode: "timestamp_ms" });
const createdAt = () =>
  timestamp("created_at")
    .notNull()
    .default(sql`(unixepoch('subsec') * 1000)`);

export const users = sqliteTable(
  "users",
  {
    id: text("id").primaryKey(),
    /** Stored lower-cased; uniqueness is case-insensitive. */
    email: text("email").notNull().unique(),
    displayName: text("display_name"),
    /** scrypt hash, never plaintext (AC-01.13). */
    passwordHash: text("password_hash").notNull(),
    role: text("role", { enum: roles }).notNull(),
    status: text("status", { enum: userStatuses }).notNull().default("active"),
    /** Forces a password change before anything else (seeded admin, AC-15.08). */
    mustChangePassword: integer("must_change_password", { mode: "boolean" }).notNull().default(false),
    emailVerifiedAt: timestamp("email_verified_at"),
    /** Consent to 利用規約 + 個人情報保護方針 at self-registration; null for accounts created before it or by an admin. */
    termsAcceptedAt: timestamp("terms_accepted_at"),
    /** TERMS_VERSION the member agreed to (src/content/legal/company.ts). */
    termsVersion: text("terms_version"),
    /** Current point balance (US-71); the ledger in points_ledger is the history. Never below 0. */
    pointsBalance: integer("points_balance").notNull().default(0),
    /**
     * Sign-up bonus for an account that registered during the campaign,
     * credited on email verification if the campaign is still on (US-71,
     * ASM-18). Null for accounts outside the campaign.
     */
    signupBonusPoints: integer("signup_bonus_points"),
    // Per-account sign-in throttling (US-01): fixed window starting at the first failure.
    failedLoginCount: integer("failed_login_count").notNull().default(0),
    failedLoginWindowStart: timestamp("failed_login_window_start"),
    loginLockedUntil: timestamp("login_locked_until"),
    lastLoginAt: timestamp("last_login_at"),
    /**
     * Soft delete: the row is kept so article ownership and the audit trail stay
     * traceable (AC-17.09). The email is replaced by a tombstone so it can be reused;
     * the original is kept in `deleted_email`.
     */
    deletedAt: timestamp("deleted_at"),
    deletedEmail: text("deleted_email"),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at"),
  },
  (table) => [index("users_role_idx").on(table.role), index("users_status_idx").on(table.status)]
);

/**
 * Server-side sessions (US-01/US-02). The cookie carries a random token; only
 * its SHA-256 is stored, so a DB leak does not leak usable sessions.
 */
export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    remember: integer("remember", { mode: "boolean" }).notNull(),
    createdAt: timestamp("created_at").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    lastSeenAt: timestamp("last_seen_at"),
    invalidatedAt: timestamp("invalidated_at"),
    ip: text("ip"),
    userAgent: text("user_agent"),
  },
  (table) => [index("sessions_user_idx").on(table.userId)]
);

export const emailTokenPurposes = ["verify_email", "reset_password", "change_email"] as const;
export type EmailTokenPurpose = (typeof emailTokenPurposes)[number];

/** Single-use links sent by email (verification, password reset). Only the hash is stored. */
export const emailTokens = sqliteTable(
  "email_tokens",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    purpose: text("purpose", { enum: emailTokenPurposes }).notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    /** Purpose-specific data, e.g. the requested new address for `change_email` (US-63). */
    payload: text("payload"),
    createdAt: timestamp("created_at").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    usedAt: timestamp("used_at"),
    /** Set when a newer link of the same purpose is issued (AC-04.06). */
    supersededAt: timestamp("superseded_at"),
  },
  (table) => [index("email_tokens_user_idx").on(table.userId, table.purpose)]
);

/** Failed sign-ins per client IP (AC-01.09), fixed window. */
export const loginThrottle = sqliteTable("login_throttle", {
  key: text("key").primaryKey(),
  windowStart: timestamp("window_start").notNull(),
  failures: integer("failures").notNull(),
});

export const planCycles = ["monthly", "yearly"] as const;
export type PlanCycle = (typeof planCycles)[number];

export const planRequestStatuses = ["pending", "activated", "withdrawn"] as const;

/** A member's request for the individual plan (US-06). At most one pending per account. */
export const planRequests = sqliteTable(
  "plan_requests",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    cycle: text("cycle", { enum: planCycles }).notNull(),
    status: text("status", { enum: planRequestStatuses }).notNull().default("pending"),
    createdAt: timestamp("created_at").notNull(),
    processedAt: timestamp("processed_at"),
    processedBy: text("processed_by"),
  },
  (table) => [
    uniqueIndex("plan_requests_one_pending_idx")
      .on(table.userId)
      .where(sql`status = 'pending'`),
    index("plan_requests_status_idx").on(table.status, table.cycle),
  ]
);

export const subscriptionStatuses = ["active", "expired", "cancelled"] as const;
export type SubscriptionStatus = (typeof subscriptionStatuses)[number];

/**
 * The member's individual plan (US-16). Dates are JST calendar dates
 * (`YYYY-MM-DD`); the plan is in effect up to and including `expires_on`.
 * History lives in the audit log.
 */
export const subscriptions = sqliteTable(
  "subscriptions",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => users.id),
    cycle: text("cycle", { enum: planCycles }).notNull(),
    status: text("status", { enum: subscriptionStatuses }).notNull(),
    startedOn: text("started_on").notNull(),
    expiresOn: text("expires_on").notNull(),
    cancelledOn: text("cancelled_on"),
    cancelReason: text("cancel_reason"),
    note: text("note"),
    updatedAt: timestamp("updated_at").notNull(),
    updatedBy: text("updated_by"),
  },
  (table) => [index("subscriptions_status_idx").on(table.status, table.expiresOn)]
);

/**
 * Plan emails already sent (US-62): one reminder and one expiry notice per
 * plan period, identified by the expiry date. The unique index makes the job
 * idempotent (AC-62.03).
 */
export const planNotifications = sqliteTable(
  "plan_notifications",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    kind: text("kind", { enum: ["reminder", "expired"] }).notNull(),
    expiresOn: text("expires_on").notNull(),
    sentAt: timestamp("sent_at").notNull(),
  },
  (table) => [uniqueIndex("plan_notifications_once_idx").on(table.userId, table.kind, table.expiresOn)]
);

/** Development / test mailbox: outgoing mail is stored here instead of being sent (D-P3 open). */
export const mailCategories = ["transactional", "notification", "digest"] as const;
export const mailStatuses = ["dev", "pending", "sending", "sent", "failed", "skipped"] as const;

/**
 * Every mail the app sends. With MAIL_DRIVER=outbox (development) rows stay
 * "dev" and are read at /dev/mailbox. With MAIL_DRIVER=brevo (D-P3) the
 * "mail-delivery" job sends "pending" rows through Brevo, transactional mail
 * first, within the daily limit (src/server/mail/delivery.ts).
 */
export const emailOutbox = sqliteTable(
  "email_outbox",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    to: text("to").notNull(),
    subject: text("subject").notNull(),
    text: text("text").notNull(),
    /** Extra headers as JSON (e.g. List-Unsubscribe for the digest, US-67). */
    headers: text("headers"),
    category: text("category", { enum: mailCategories }).notNull().default("transactional"),
    status: text("status", { enum: mailStatuses }).notNull().default("dev"),
    attempts: integer("attempts").notNull().default(0),
    /** Retry time for "pending"; claim expiry for "sending". */
    nextAttemptAt: timestamp("next_attempt_at"),
    sentAt: timestamp("sent_at"),
    providerMessageId: text("provider_message_id"),
    lastError: text("last_error"),
    createdAt: timestamp("created_at").notNull(),
  },
  (table) => [index("email_outbox_status_idx").on(table.status, table.category, table.id)]
);

/** Daily digest opt-in (US-67). A row means "subscribed". */
export const digestSubscriptions = sqliteTable("digest_subscriptions", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id),
  createdAt: timestamp("created_at").notNull(),
});

/** One digest per subscriber per JST day (AC-67.02). */
export const digestDeliveries = sqliteTable(
  "digest_deliveries",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    day: text("day").notNull(),
    articleCount: integer("article_count").notNull(),
    sentAt: timestamp("sent_at").notNull(),
  },
  (table) => [uniqueIndex("digest_deliveries_once_idx").on(table.userId, table.day)]
);

/**
 * Append-only audit log (US-14). UPDATE and DELETE are blocked at the
 * database layer by triggers (see the custom migration), so even the
 * application's own connection cannot rewrite history (AC-14.08).
 *
 * `actor_id` is intentionally not a foreign key: deleting a user must never
 * remove or alter the audit trail.
 */
export const auditLog = sqliteTable(
  "audit_log",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    occurredAt: timestamp("occurred_at").notNull(),
    /** User id, or null for anonymous callers and system jobs. */
    actorId: text("actor_id"),
    /** Human-readable actor: email, "anonymous", or "system:<job>". */
    actorLabel: text("actor_label").notNull(),
    action: text("action").notNull(),
    targetType: text("target_type").notNull(),
    targetId: text("target_id"),
    targetLabel: text("target_label"),
    result: text("result", { enum: ["success", "denied"] }).notNull(),
    /** Reason / note, e.g. rejection or cancellation reason. */
    note: text("note"),
    ip: text("ip"),
  },
  (table) => [
    index("audit_log_occurred_at_idx").on(table.occurredAt),
    index("audit_log_actor_idx").on(table.actorId),
    index("audit_log_action_idx").on(table.action),
    index("audit_log_target_idx").on(table.targetType, table.targetId),
  ]
);

/** Site sections (US-60): managed by admins; order drives the navigation. */
export const categories = sqliteTable("categories", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  /** Navigation order, ascending. */
  position: integer("position").notNull().default(0),
  /** Hidden: not in navigation or the editor; its page is 404; its articles stay readable (ASM-06). */
  hidden: integer("hidden", { mode: "boolean" }).notNull().default(false),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at"),
});

/**
 * Managed sub-topics of a category (US-61). Articles keep the topic **name**
 * in `articles.topic` (used by the category filter); renaming / merging a
 * topic rewrites that column.
 */
export const topics = sqliteTable(
  "topics",
  {
    id: text("id").primaryKey(),
    categoryId: text("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    position: integer("position").notNull().default(0),
    /** Hidden: no longer offered in the editor; articles keep it (AC-61.05). */
    hidden: integer("hidden", { mode: "boolean" }).notNull().default(false),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at"),
  },
  (table) => [uniqueIndex("topics_category_name_idx").on(table.categoryId, table.name)]
);

/**
 * Article metadata (US-50 article M1). The body is never stored here:
 * `content_key` points at the current HTML file in the private content store.
 */
export const articles = sqliteTable(
  "articles",
  {
    id: text("id").primaryKey(),
    /**
     * Short public id (8 × [a-z0-9]) used as the last part of the URL.
     * Nullable only for the ALTER TABLE; every row has one (see migration 0007).
     */
    publicId: text("public_id").unique(),
    /** The words part of the slug, as typed by the author (e.g. "land-law-housing"). */
    slugBase: text("slug_base"),
    /**
     * Full URL slug `{category}-{slugBase}-{publicId}` (e.g.
     * economy-land-law-housing-k3x9q2ab), recomputed while unpublished.
     */
    slug: text("slug").notNull().unique(),
    /** Set at first publish; the slug can never change afterwards (TRANS-20). */
    slugLocked: integer("slug_locked", { mode: "boolean" }).notNull().default(false),
    title: text("title").notNull(),
    categoryId: text("category_id").references(() => categories.id),
    topic: text("topic"),
    sapo: text("sapo"),
    coverImageUrl: text("cover_image_url"),
    coverImageAlt: text("cover_image_alt"),
    coverImageCaption: text("cover_image_caption"),
    authorId: text("author_id")
      .notNull()
      .references(() => users.id),
    /** JSON array of strings. */
    keywords: text("keywords", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    readingTimeMinutes: integer("reading_time_minutes"),
    status: text("status", { enum: articleStatuses }).notNull().default("draft"),
    /** Key of the current sanitized HTML body in the content store. */
    contentKey: text("content_key"),
    /** Plain-text length of the sanitized body, used by the preview rule without reading the file. */
    contentChars: integer("content_chars"),
    originalPublishedAt: timestamp("original_published_at"),
    publishedAt: timestamp("published_at"),
    lastEditorId: text("last_editor_id").references(() => users.id),
    /** Set while `scheduled`; cleared when the schedule is cancelled or the article withdrawn (AC-21.08). */
    scheduledAt: timestamp("scheduled_at"),
    /** Who set the schedule; becomes the publisher when the job publishes (AC-36.06). */
    scheduledBy: text("scheduled_by"),
    /** Latest submission for review; the queue is ordered by it (AC-30.03). */
    submittedAt: timestamp("submitted_at"),
    /** Created through the editor API with an AI writing tool (US-74). Shown to editorial staff only, never to readers. */
    aiAssisted: integer("ai_assisted", { mode: "boolean" }).notNull().default(false),
    approvedBy: text("approved_by"),
    approvedAt: timestamp("approved_at"),
    /** Who made the article visible last (publish, republish or scheduled publish). */
    publishedBy: text("published_by"),
    lastUnpublishReason: text("last_unpublish_reason"),
    /** Reason given at the last rejection; shown to the owner until the next submission (AC-24.03). */
    lastRejectionReason: text("last_rejection_reason"),
    deletedAt: timestamp("deleted_at"),
    /** Holding-table expiry: physical deletion is due after this instant (US-25). */
    purgeAfter: timestamp("purge_after"),
    /** Comments closed by a moderator (US-66, AC-66.04). */
    commentsClosed: integer("comments_closed", { mode: "boolean" }).notNull().default(false),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at"),
  },
  (table) => [
    index("articles_status_idx").on(table.status),
    index("articles_author_idx").on(table.authorId),
    index("articles_category_idx").on(table.categoryId),
  ]
);

export const revisionStatuses = ["rev_draft", "rev_in_review", "rev_approved", "rev_scheduled"] as const;
export type RevisionStatus = (typeof revisionStatuses)[number];

/**
 * Revision of a published article (US-21, TRANS-21…30). Holds a full copy of
 * the editable metadata plus its own content key; the live article is not
 * touched until the revision is published (Phase 3). At most one open
 * revision per article (partial unique index).
 */
export const articleRevisions = sqliteTable(
  "article_revisions",
  {
    id: text("id").primaryKey(),
    articleId: text("article_id")
      .notNull()
      .references(() => articles.id),
    status: text("status", { enum: revisionStatuses }).notNull().default("rev_draft"),
    title: text("title").notNull(),
    categoryId: text("category_id").references(() => categories.id),
    topic: text("topic"),
    sapo: text("sapo"),
    coverImageUrl: text("cover_image_url"),
    coverImageAlt: text("cover_image_alt"),
    coverImageCaption: text("cover_image_caption"),
    keywords: text("keywords", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    readingTimeMinutes: integer("reading_time_minutes"),
    contentKey: text("content_key"),
    scheduledAt: timestamp("scheduled_at"),
    scheduledBy: text("scheduled_by"),
    submittedAt: timestamp("submitted_at"),
    approvedBy: text("approved_by"),
    approvedAt: timestamp("approved_at"),
    lastRejectionReason: text("last_rejection_reason"),
    createdBy: text("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at").notNull(),
    updatedAt: timestamp("updated_at"),
    lastEditorId: text("last_editor_id").references(() => users.id),
    /** Set when the revision is published or cancelled; open revisions have null. */
    closedAt: timestamp("closed_at"),
    closeReason: text("close_reason", { enum: ["published", "cancelled"] }),
  },
  (table) => [
    uniqueIndex("article_revisions_one_open_idx")
      .on(table.articleId)
      .where(sql`closed_at IS NULL`),
  ]
);

/**
 * Every HTML body ever written (AC-21.13): saves never overwrite, and the
 * 30-day purge deletes all versions of an article (AC-25.07).
 */
export const contentVersions = sqliteTable(
  "content_versions",
  {
    key: text("key").primaryKey(),
    articleId: text("article_id").notNull(),
    revisionId: text("revision_id"),
    createdAt: timestamp("created_at").notNull(),
    createdBy: text("created_by"),
  },
  (table) => [index("content_versions_article_idx").on(table.articleId)]
);

/** Public images uploaded for articles (DEC-22: public, no signed URL). */
export const mediaAssets = sqliteTable("media_assets", {
  key: text("key").primaryKey(),
  contentType: text("content_type").notNull(),
  size: integer("size").notNull(),
  uploadedBy: text("uploaded_by"),
  createdAt: timestamp("created_at").notNull(),
});

/**
 * Which images an article / revision references (cover + body), rebuilt on
 * every save, so the purge can tell orphaned images from shared ones (AC-25.08).
 */
export const articleImages = sqliteTable(
  "article_images",
  {
    ownerType: text("owner_type", { enum: ["article", "revision"] }).notNull(),
    ownerId: text("owner_id").notNull(),
    articleId: text("article_id").notNull(),
    imageKey: text("image_key").notNull(),
  },
  (table) => [
    uniqueIndex("article_images_unique_idx").on(table.ownerType, table.ownerId, table.imageKey),
    index("article_images_key_idx").on(table.imageKey),
  ]
);

/**
 * Time-limited free reading of one article (US-37). Always per article
 * (DEC-15), always with an end (DEC-12). At most one active window per
 * article. Effective only while the article is `published`.
 */
export const unlockWindows = sqliteTable(
  "unlock_windows",
  {
    id: text("id").primaryKey(),
    articleId: text("article_id")
      .notNull()
      .references(() => articles.id),
    startsAt: timestamp("starts_at").notNull(),
    endsAt: timestamp("ends_at").notNull(),
    /** The start was left at the scheduled publish time and moves with the schedule (AC-37.05). */
    followsSchedule: integer("follows_schedule", { mode: "boolean" }).notNull().default(false),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at").notNull(),
    updatedBy: text("updated_by"),
    updatedAt: timestamp("updated_at"),
    cancelledAt: timestamp("cancelled_at"),
    cancelledBy: text("cancelled_by"),
  },
  (table) => [
    uniqueIndex("unlock_windows_one_active_idx")
      .on(table.articleId)
      .where(sql`cancelled_at IS NULL`),
  ]
);

export type UnlockWindow = typeof unlockWindows.$inferSelect;

/**
 * Article page views for the access ranking (US-45). One row per
 * (article, visitor, hour): the unique index enforces "1 view / article /
 * hour / visitor" (AC-45.01). Editorial roles and known bots are never
 * written (AC-45.03/04).
 */
export const articleViews = sqliteTable(
  "article_views",
  {
    articleId: text("article_id")
      .notNull()
      .references(() => articles.id),
    /** User id for members, a hash of IP + user agent for anonymous visitors. */
    visitorKey: text("visitor_key").notNull(),
    /** Start of the hour (UTC epoch ms) the view falls in. */
    hourBucket: integer("hour_bucket").notNull(),
    viewedAt: timestamp("viewed_at").notNull(),
  },
  (table) => [
    uniqueIndex("article_views_once_per_hour_idx").on(table.articleId, table.visitorKey, table.hourBucket),
    index("article_views_viewed_at_idx").on(table.viewedAt),
  ]
);

/**
 * Pending full-text index work (US-48). Publishing enqueues the article
 * inside its transaction; the indexer reads the body from the content store
 * afterwards. Removal from the index is never queued: it happens inside the
 * unpublish / delete transaction itself (AC-48.09).
 */
export const searchIndexQueue = sqliteTable("search_index_queue", {
  articleId: text("article_id").primaryKey(),
  queuedAt: timestamp("queued_at").notNull(),
});

/**
 * Reader comments (US-65). Plain text only. A moderator "delete" or an
 * author "delete" removes the row (AC-65.06, AC-66.03); the audit log keeps
 * the trace. Hidden comments stay for moderators and can be restored.
 */
export const comments = sqliteTable(
  "comments",
  {
    id: text("id").primaryKey(),
    articleId: text("article_id")
      .notNull()
      .references(() => articles.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    body: text("body").notNull(),
    createdAt: timestamp("created_at").notNull(),
    hiddenAt: timestamp("hidden_at"),
    hiddenBy: text("hidden_by"),
    hiddenReason: text("hidden_reason"),
  },
  (table) => [index("comments_article_idx").on(table.articleId, table.createdAt), index("comments_user_idx").on(table.userId, table.createdAt)]
);

/** Reports of a comment by readers (AC-65.07): one per reader per comment. */
export const commentReports = sqliteTable(
  "comment_reports",
  {
    commentId: text("comment_id")
      .notNull()
      .references(() => comments.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    reason: text("reason").notNull(),
    createdAt: timestamp("created_at").notNull(),
  },
  (table) => [uniqueIndex("comment_reports_once_idx").on(table.commentId, table.userId)]
);

/** Reader bookmarks (US-43). Unpublished articles stay saved but are hidden from the list. */
export const savedArticles = sqliteTable(
  "saved_articles",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    articleId: text("article_id")
      .notNull()
      .references(() => articles.id),
    createdAt: timestamp("created_at").notNull(),
  },
  (table) => [uniqueIndex("saved_articles_pk").on(table.userId, table.articleId), index("saved_articles_article_idx").on(table.articleId)]
);
/**
 * Latest exchange rates (US-69), written by the "exchange-rates" job from
 * Frankfurter and read by every page. Pages never call the API themselves.
 */
export const exchangeRates = sqliteTable("exchange_rates", {
  /** "USD/VND": VND per 1 unit of the base currency. */
  pair: text("pair").primaryKey(),
  rate: real("rate").notNull(),
  /** Rate on the previous date of the series, for the day-over-day change. */
  previousRate: real("previous_rate"),
  /** Date the rate applies to, as published (YYYY-MM-DD). */
  rateDate: text("rate_date").notNull(),
  fetchedAt: timestamp("fetched_at").notNull(),
});

/** Throttling state of jobs that call outside services (last attempt, success or not). */
export const jobState = sqliteTable("job_state", {
  name: text("name").primaryKey(),
  lastAttemptAt: timestamp("last_attempt_at").notNull(),
  lastError: text("last_error"),
});

/** Every change of a point balance (US-71). Append-only. */
export const pointsLedger = sqliteTable(
  "points_ledger",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    /** Positive = credited, negative = spent. */
    delta: integer("delta").notNull(),
    balanceAfter: integer("balance_after").notNull(),
    reason: text("reason", { enum: ["signup_bonus", "redeem_premium"] }).notNull(),
    /** e.g. the premium period bought with the points. */
    note: text("note"),
    createdAt: timestamp("created_at").notNull(),
  },
  (table) => [index("points_ledger_user_idx").on(table.userId, table.createdAt)]
);

/**
 * Addresses that already received the sign-up bonus (AC-71.02), as a SHA-256
 * of the normalised address, kept after the account is deleted (ASM-17).
 */
export const signupBonusClaims = sqliteTable("signup_bonus_claims", {
  emailHash: text("email_hash").primaryKey(),
  userId: text("user_id").notNull(),
  claimedAt: timestamp("claimed_at").notNull(),
});

/**
 * Editor API tokens (US-74). Issued by an admin to a reporter; only a SHA-256
 * of the secret is stored, the plain token is shown once. `prefix` (the first
 * characters) lets people tell tokens apart in lists.
 */
export const apiTokens = sqliteTable(
  "api_tokens",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    name: text("name").notNull(),
    tokenHash: text("token_hash").notNull(),
    prefix: text("prefix").notNull(),
    createdAt: timestamp("created_at").notNull(),
    createdBy: text("created_by").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    lastUsedAt: timestamp("last_used_at"),
    revokedAt: timestamp("revoked_at"),
    revokedBy: text("revoked_by"),
  },
  (table) => [uniqueIndex("api_tokens_hash_idx").on(table.tokenHash), index("api_tokens_user_idx").on(table.userId)]
);
export type ApiToken = typeof apiTokens.$inferSelect;

export type User = typeof users.$inferSelect;
export type ArticleRevision = typeof articleRevisions.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type AuditLogRow = typeof auditLog.$inferSelect;
export type Article = typeof articles.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type Subscription = typeof subscriptions.$inferSelect;
export type PlanRequest = typeof planRequests.$inferSelect;

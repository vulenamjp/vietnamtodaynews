import "server-only";

import { z } from "zod";

/**
 * Single source of truth for every "(default)" number in the user stories
 * (implementation plan A-P6). Each value can be overridden through an
 * environment variable without touching business code.
 *
 * Secrets (signing key) have no default: a missing secret is a hard error,
 * never a silent fallback (AC-53.03).
 */

const intFrom = (fallback: number) => z.coerce.number().int().positive().default(fallback);

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

  // --- Storage -----------------------------------------------------------
  /** Path of the SQLite file in development / test. */
  DATABASE_FILE: z.string().min(1).default(".data/dev.sqlite"),
  /**
   * Article bodies: "local" = folder + dev CDN route (development);
   * "s3" = private S3-compatible bucket, e.g. Cloudflare R2 (D-P1).
   */
  CONTENT_STORE_DRIVER: z.enum(["local", "s3"]).default("local"),
  /** Images: "local" = MEDIA_DIR served by /media; "s3" = public bucket behind MEDIA_BASE_URL. */
  MEDIA_STORE_DRIVER: z.enum(["local", "s3"]).default("local"),
  /** S3 API endpoint. Cloudflare R2: https://<ACCOUNT_ID>.r2.cloudflarestorage.com */
  S3_ENDPOINT: z.string().url().optional(),
  /** "auto" for R2. */
  S3_REGION: z.string().min(1).default("auto"),
  S3_ACCESS_KEY_ID: z.string().min(1).optional(),
  S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  /** Private bucket for article bodies. Must never be public. */
  S3_CONTENT_BUCKET: z.string().min(1).optional(),
  /** Public bucket for images (served through MEDIA_BASE_URL). */
  S3_MEDIA_BUCKET: z.string().min(1).optional(),
  /** Folder that plays the role of the private bucket in development. */
  CONTENT_STORE_DIR: z.string().min(1).default(".data/content"),
  /** Base URL that signed content URLs point at (the dev CDN route in development). */
  CONTENT_STORE_BASE_URL: z.string().url().default("http://localhost:3000/dev-cdn"),
  /** Folder holding public article images in development (stand-in for the public CDN). */
  MEDIA_DIR: z.string().min(1).default(".data/media"),
  /** Public base URL of images; a path is served by the /media route, a full URL points at a CDN. */
  MEDIA_BASE_URL: z.string().min(1).default("/media"),
  MEDIA_MAX_BYTES: intFrom(5 * 1024 * 1024),
  /** HMAC key for signed content URLs. Required, no default (AC-53.03). */
  CONTENT_SIGNING_KEY: z.string().min(32, "CONTENT_SIGNING_KEY must be at least 32 characters").optional(),

  /** Absolute origin used in links inside emails. */
  APP_BASE_URL: z.string().url().default("http://localhost:3000"),
  /** Contact shown in security notices (e.g. "your email was changed", US-63). */
  SUPPORT_EMAIL: z.string().min(3).default("support@vietnamtoday.example"),

  // --- Client IP (rate limits, audit log) ----------------------------------
  /**
   * Header the client IP is read from. "x-forwarded-for" (default) is read
   * from the right, skipping proxies we trust; any other header (e.g.
   * "cf-connecting-ip", "x-real-ip") must be one the proxy overwrites.
   */
  CLIENT_IP_HEADER: z
    .string()
    .regex(/^[a-z0-9-]+$/i)
    .transform((v) => v.toLowerCase())
    .default("x-forwarded-for"),
  /**
   * How many proxies in front of the app append to X-Forwarded-For. 1 = one
   * load balancer / reverse proxy (or none: Next.js then adds the socket
   * address itself). Entries left of that position are client-supplied and
   * ignored.
   */
  TRUSTED_PROXY_HOPS: intFrom(1),

  // --- Defaults from the stories (A-P6) ----------------------------------
  LOGIN_MAX_FAILED_ATTEMPTS: intFrom(5),
  LOGIN_LOCK_MINUTES: intFrom(15),
  REMEMBER_ME_DAYS: intFrom(30),
  PASSWORD_RESET_LINK_MINUTES: intFrom(60),
  RENEWAL_REMINDER_DAYS: intFrom(7),
  /**
   * Who reads full articles. "members" (launch phase): every member whose email
   * is verified, free of charge; purchase prompts are hidden. "paid": only a
   * plan in effect (or an open unlock window), as in section 7.2.
   */
  ACCESS_MODE: z.enum(["members", "paid"]).default("members"),
  PREVIEW_MAX_CHARS: intFrom(300),
  PREVIEW_DIVISOR: intFrom(3),
  TRASH_RETENTION_DAYS: intFrom(30),
  SCHEDULED_PUBLISH_MAX_DELAY_SECONDS: intFrom(60),
  SIGNED_URL_TTL_SECONDS: intFrom(300),
  RANKING_VIEW_WINDOW_MINUTES: intFrom(60),
  RANKING_TOP_N: intFrom(4),
  RANKING_REFRESH_MINUTES: intFrom(10),
  CACHE_REFRESH_MAX_SECONDS: intFrom(60),

  // --- Part 4 (US-60…US-68) ------------------------------------------------
  PUBLIC_API_PAGE_SIZE: intFrom(20),
  PUBLIC_API_MAX_PAGE_SIZE: intFrom(50),
  PUBLIC_API_RATE_PER_MINUTE: intFrom(60),
  PUBLIC_API_CACHE_SECONDS: intFrom(60),
  /** Hour (JST, 0–23) at which the daily digest goes out (US-67). */
  DIGEST_SEND_HOUR_JST: z.coerce.number().int().min(0).max(23).default(7),
  DIGEST_MAX_ITEMS: intFrom(20),
  COMMENT_MAX_CHARS: intFrom(1000),
  COMMENT_RATE_LIMIT: intFrom(5),
  COMMENT_RATE_WINDOW_MINUTES: intFrom(10),

  // --- Mail (D-P3: Brevo) ----------------------------------------------------
  /** "outbox" = keep mail in email_outbox (/dev/mailbox); "brevo" = send through the Brevo API. */
  MAIL_DRIVER: z.enum(["outbox", "brevo"]).default("outbox"),
  BREVO_API_KEY: z.string().min(1).optional(),
  BREVO_API_BASE_URL: z.string().url().default("https://api.brevo.com/v3"),
  /** Sender address on the domain authenticated in Brevo, e.g. no-reply@your-domain. */
  MAIL_FROM_ADDRESS: z.string().email().optional(),
  MAIL_FROM_NAME: z.string().min(1).default("Vietnam Today News"),
  /** Mails per rolling 24 hours (Brevo free plan: 300/day). */
  MAIL_DAILY_LIMIT: intFrom(300),
  /** Sent / failed / skipped rows are deleted after this many days (they contain links with tokens). */
  MAIL_OUTBOX_RETENTION_DAYS: intFrom(7),

  // --- Points (US-71) -------------------------------------------------------
  /** Sign-up bonus credited on email verification. 0 ends the campaign. */
  POINTS_SIGNUP_BONUS: z.coerce.number().int().min(0).default(100),
  /** Points for one month of premium. */
  POINTS_PER_PREMIUM_MONTH: intFrom(90),
  /** Sign-up bonuses credited per client IP per 24 hours; later verifications from that IP get none. */
  POINTS_BONUS_MAX_PER_IP_PER_DAY: intFrom(3),

  // --- Sign-up abuse protection -------------------------------------------
  /** Registration attempts per client IP per hour (all outcomes). */
  REGISTER_IP_MAX_PER_HOUR: intFrom(5),
  /** Registration attempts per (normalised) email address per 24 hours; caps mail sent to one inbox. */
  REGISTER_EMAIL_MAX_PER_DAY: intFrom(3),
  /** Verification e-mails a signed-in member can have re-sent per 24 hours. */
  VERIFY_RESEND_MAX_PER_DAY: intFrom(3),
  /** A registration form sent back faster than this after it was shown is treated as a bot. 0 turns it off. */
  REGISTER_MIN_FILL_SECONDS: z.coerce.number().int().min(0).default(3),
  /** Password-reset requests per client IP per hour (all outcomes). */
  PASSWORD_RESET_IP_MAX_PER_HOUR: intFrom(5),
  /** Reset mails per (normalised) mailbox per 24 hours; past it the usual answer comes back, nothing is sent. */
  PASSWORD_RESET_EMAIL_MAX_PER_DAY: intFrom(3),

  // --- Editor API (US-74) ----------------------------------------------------
  /** Lifetime of an editor API token. */
  API_TOKEN_DAYS: intFrom(90),
  /** Requests per token per minute; failed authentications are limited per client IP at the same rate. */
  EDITOR_API_RATE_PER_MINUTE: intFrom(60),

  // --- Exchange rates (US-69) ----------------------------------------------
  /** Frankfurter API origin; change only to point at a self-hosted instance. */
  FX_API_BASE_URL: z.string().url().default("https://api.frankfurter.dev"),
  FX_REFRESH_MINUTES: intFrom(60),
  FX_TIMEOUT_SECONDS: intFrom(10),

  // --- Values the stories leave to the implementation (recorded in docs) -
  /** Failed sign-ins allowed per client IP per window before it is throttled (AC-01.09). */
  LOGIN_IP_MAX_FAILURES: intFrom(20),
  LOGIN_IP_WINDOW_MINUTES: intFrom(15),
  /** Server-side lifetime of a session without "remember me"; the cookie itself dies with the browser. */
  SESSION_HOURS: intFrom(12),
  EMAIL_VERIFY_LINK_HOURS: intFrom(24),
  /** Link sent to accounts created by an admin so the owner sets their own password (AC-11.07). */
  ACCOUNT_SETUP_LINK_HOURS: intFrom(72),
  PASSWORD_MIN_LENGTH: intFrom(8),
  USER_LIST_PAGE_SIZE: intFrom(20),
  /** Payment guidance shown after a plan request (AC-06.04); provided by operations. */
  PLAN_PAYMENT_INSTRUCTIONS: z
    .string()
    .min(1)
    .default(
      "お申し込みありがとうございます。担当者よりお振込先をメールでご案内します。お振込の確認後、1〜2営業日以内にプランを有効化いたします。"
    ),
}).superRefine((env, issue) => {
  const fail = (path: string, message: string) => issue.addIssue({ code: "custom", path: [path], message });
  const content = env.CONTENT_STORE_DRIVER === "s3";
  const media = env.MEDIA_STORE_DRIVER === "s3";
  if (content || media) {
    if (!env.S3_ENDPOINT) fail("S3_ENDPOINT", "required when a store driver is s3");
    if (!env.S3_ACCESS_KEY_ID) fail("S3_ACCESS_KEY_ID", "required when a store driver is s3");
    if (!env.S3_SECRET_ACCESS_KEY) fail("S3_SECRET_ACCESS_KEY", "required when a store driver is s3");
  }
  if (content && !env.S3_CONTENT_BUCKET) fail("S3_CONTENT_BUCKET", "required when CONTENT_STORE_DRIVER=s3");
  if (media) {
    if (!env.S3_MEDIA_BUCKET) fail("S3_MEDIA_BUCKET", "required when MEDIA_STORE_DRIVER=s3");
    if (!/^https:\/\//.test(env.MEDIA_BASE_URL)) fail("MEDIA_BASE_URL", "must be the public https URL of the image bucket when MEDIA_STORE_DRIVER=s3");
  }
  if (env.MAIL_DRIVER === "brevo") {
    if (!env.BREVO_API_KEY) fail("BREVO_API_KEY", "required when MAIL_DRIVER=brevo");
    if (!env.MAIL_FROM_ADDRESS) fail("MAIL_FROM_ADDRESS", "required when MAIL_DRIVER=brevo (an address on the domain authenticated in Brevo)");
  }
  // Bodies in the public image bucket would be readable by anyone (US-53).
  if (content && media && env.S3_CONTENT_BUCKET && env.S3_CONTENT_BUCKET === env.S3_MEDIA_BUCKET) {
    fail("S3_CONTENT_BUCKET", "must not be the public image bucket");
  }
});

export type AppConfig = ReturnType<typeof toConfig>;

function toConfig(env: z.infer<typeof envSchema>) {
  return {
    env: env.NODE_ENV,
    database: { file: env.DATABASE_FILE },
    contentStore: {
      driver: env.CONTENT_STORE_DRIVER,
      dir: env.CONTENT_STORE_DIR,
      baseUrl: env.CONTENT_STORE_BASE_URL.replace(/\/+$/, ""),
      signingKey: env.CONTENT_SIGNING_KEY,
      signedUrlTtlSeconds: env.SIGNED_URL_TTL_SECONDS,
    },
    media: { driver: env.MEDIA_STORE_DRIVER, dir: env.MEDIA_DIR, baseUrl: env.MEDIA_BASE_URL.replace(/\/+$/, ""), maxBytes: env.MEDIA_MAX_BYTES },
    s3: {
      endpoint: env.S3_ENDPOINT?.replace(/\/+$/, ""),
      region: env.S3_REGION,
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY,
      contentBucket: env.S3_CONTENT_BUCKET,
      mediaBucket: env.S3_MEDIA_BUCKET,
    },
    appBaseUrl: env.APP_BASE_URL.replace(/\/+$/, ""),
    supportEmail: env.SUPPORT_EMAIL,
    clientIp: { header: env.CLIENT_IP_HEADER, trustedProxyHops: env.TRUSTED_PROXY_HOPS },
    auth: {
      maxFailedAttempts: env.LOGIN_MAX_FAILED_ATTEMPTS,
      lockMinutes: env.LOGIN_LOCK_MINUTES,
      rememberMeDays: env.REMEMBER_ME_DAYS,
      passwordResetLinkMinutes: env.PASSWORD_RESET_LINK_MINUTES,
      ipMaxFailures: env.LOGIN_IP_MAX_FAILURES,
      ipWindowMinutes: env.LOGIN_IP_WINDOW_MINUTES,
      sessionHours: env.SESSION_HOURS,
      emailVerifyLinkHours: env.EMAIL_VERIFY_LINK_HOURS,
      accountSetupLinkHours: env.ACCOUNT_SETUP_LINK_HOURS,
      passwordMinLength: env.PASSWORD_MIN_LENGTH,
      registerIpMaxPerHour: env.REGISTER_IP_MAX_PER_HOUR,
      registerEmailMaxPerDay: env.REGISTER_EMAIL_MAX_PER_DAY,
      verifyResendMaxPerDay: env.VERIFY_RESEND_MAX_PER_DAY,
      registerMinFillSeconds: env.REGISTER_MIN_FILL_SECONDS,
      resetIpMaxPerHour: env.PASSWORD_RESET_IP_MAX_PER_HOUR,
      resetEmailMaxPerDay: env.PASSWORD_RESET_EMAIL_MAX_PER_DAY,
    },
    admin: { userListPageSize: env.USER_LIST_PAGE_SIZE },
    plans: { renewalReminderDays: env.RENEWAL_REMINDER_DAYS, paymentInstructions: env.PLAN_PAYMENT_INSTRUCTIONS },
    access: { mode: env.ACCESS_MODE },
    preview: { maxChars: env.PREVIEW_MAX_CHARS, divisor: env.PREVIEW_DIVISOR },
    trash: { retentionDays: env.TRASH_RETENTION_DAYS },
    publishing: { scheduledMaxDelaySeconds: env.SCHEDULED_PUBLISH_MAX_DELAY_SECONDS },
    ranking: {
      viewWindowMinutes: env.RANKING_VIEW_WINDOW_MINUTES,
      topN: env.RANKING_TOP_N,
      refreshMinutes: env.RANKING_REFRESH_MINUTES,
    },
    cache: { refreshMaxSeconds: env.CACHE_REFRESH_MAX_SECONDS },
    comments: { maxChars: env.COMMENT_MAX_CHARS, rateLimit: env.COMMENT_RATE_LIMIT, rateWindowMinutes: env.COMMENT_RATE_WINDOW_MINUTES },
    digest: { sendHourJst: env.DIGEST_SEND_HOUR_JST, maxItems: env.DIGEST_MAX_ITEMS },
    mail: {
      driver: env.MAIL_DRIVER,
      brevoApiKey: env.BREVO_API_KEY,
      brevoApiBaseUrl: env.BREVO_API_BASE_URL.replace(/\/+$/, ""),
      fromAddress: env.MAIL_FROM_ADDRESS,
      fromName: env.MAIL_FROM_NAME,
      dailyLimit: env.MAIL_DAILY_LIMIT,
      retentionDays: env.MAIL_OUTBOX_RETENTION_DAYS,
    },
    points: { signupBonus: env.POINTS_SIGNUP_BONUS, perPremiumMonth: env.POINTS_PER_PREMIUM_MONTH, bonusMaxPerIpPerDay: env.POINTS_BONUS_MAX_PER_IP_PER_DAY },
    fx: { apiBaseUrl: env.FX_API_BASE_URL.replace(/\/+$/, ""), refreshMinutes: env.FX_REFRESH_MINUTES, timeoutSeconds: env.FX_TIMEOUT_SECONDS },
    editorApi: { tokenDays: env.API_TOKEN_DAYS, ratePerMinute: env.EDITOR_API_RATE_PER_MINUTE },
    publicApi: {
      pageSize: env.PUBLIC_API_PAGE_SIZE,
      maxPageSize: env.PUBLIC_API_MAX_PAGE_SIZE,
      ratePerMinute: env.PUBLIC_API_RATE_PER_MINUTE,
      cacheSeconds: env.PUBLIC_API_CACHE_SECONDS,
    },
  } as const;
}

/** Parses a config from an env-like object. Exported for tests. */
export function loadConfig(source: Record<string, string | undefined> = process.env): AppConfig {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ");
    throw new Error(`Invalid configuration: ${issues}`);
  }
  return toConfig(parsed.data);
}

let cached: AppConfig | undefined;

/** Process-wide config, parsed once on first use. */
export function getConfig(): AppConfig {
  cached ??= loadConfig();
  return cached;
}

/** Test hook: forget the cached config so a changed env is re-read. */
export function resetConfigForTests() {
  cached = undefined;
}

/** Returns the signing key or throws: signing must never run without one (AC-53.03). */
export function requireSigningKey(config: AppConfig = getConfig()): string {
  const key = config.contentStore.signingKey;
  if (!key) {
    throw new Error("CONTENT_SIGNING_KEY is not set. Signed content URLs cannot be issued without a secret key.");
  }
  return key;
}

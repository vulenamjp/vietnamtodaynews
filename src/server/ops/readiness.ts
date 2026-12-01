import { openPlaceholders } from "@/content/legal/placeholders";
import { loadConfig } from "@/server/config";

/**
 * Production go/no-go checks on the environment (Phase 6 hardening).
 * Pure: takes an env-like object and reports, it never connects anywhere.
 * `npm run check:prod` prints the result and exits 1 on any blocker.
 */

export type ReadinessLevel = "blocker" | "warning" | "ok";
export type ReadinessItem = { level: ReadinessLevel; key: string; message: string };

const isLocalUrl = (value: string) => {
  try {
    const host = new URL(value).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "::1" || host.endsWith(".local");
  } catch {
    return true;
  }
};

export function checkProductionReadiness(
  env: Record<string, string | undefined>,
  options: { legalPlaceholders?: string[] } = {}
): ReadinessItem[] {
  const legalPlaceholders = options.legalPlaceholders ?? openPlaceholders();
  const items: ReadinessItem[] = [];
  const add = (level: ReadinessLevel, key: string, message: string) => items.push({ level, key, message });

  let config;
  try {
    config = loadConfig(env);
  } catch (error) {
    add("blocker", "config", error instanceof Error ? error.message : String(error));
    return items;
  }

  if (config.env !== "production") add("blocker", "NODE_ENV", `is "${config.env}"; production builds must run with NODE_ENV=production`);
  else add("ok", "NODE_ENV", "production");

  if (!config.contentStore.signingKey) add("blocker", "CONTENT_SIGNING_KEY", "not set; signed content URLs cannot be issued (AC-53.03)");
  else if (new Set(config.contentStore.signingKey).size < 10) add("blocker", "CONTENT_SIGNING_KEY", "looks like a placeholder (too few distinct characters)");
  else add("ok", "CONTENT_SIGNING_KEY", "set");

  if (!config.appBaseUrl.startsWith("https://") || isLocalUrl(config.appBaseUrl)) {
    add("blocker", "APP_BASE_URL", `"${config.appBaseUrl}" — links in mails, canonical URLs and the sitemap need the public https origin`);
  } else add("ok", "APP_BASE_URL", config.appBaseUrl);

  const s3Endpoint = config.s3.endpoint ?? "";
  if (config.contentStore.driver === "local") {
    add("blocker", "CONTENT_STORE_DRIVER", "local: article bodies are in a folder on the app server; set CONTENT_STORE_DRIVER=s3 and the private R2 bucket (D-P1)");
  } else if (!s3Endpoint.startsWith("https://") || isLocalUrl(s3Endpoint)) {
    add("blocker", "S3_ENDPOINT", `"${s3Endpoint}" — the bucket endpoint must be a public https URL (R2: https://<ACCOUNT_ID>.r2.cloudflarestorage.com)`);
  } else add("ok", "CONTENT_STORE_DRIVER", `s3, private bucket "${config.s3.contentBucket}"`);

  if (config.media.driver === "local") {
    add("warning", "MEDIA_STORE_DRIVER", "local: images are served from the app's disk (/media); set MEDIA_STORE_DRIVER=s3 with the public image bucket, or keep MEDIA_DIR on persistent storage");
  } else if (/\.r2\.dev$/i.test(new URL(config.media.baseUrl).hostname)) {
    add("warning", "MEDIA_BASE_URL", "an r2.dev address is rate-limited and meant for development; connect a custom domain to the image bucket");
  } else add("ok", "MEDIA_STORE_DRIVER", `s3, public bucket "${config.s3.mediaBucket}" at ${config.media.baseUrl}`);

  const { auth: a, points: p } = config;
  if (a.registerIpMaxPerHour > 20 || p.bonusMaxPerIpPerDay > 10 || a.registerMinFillSeconds === 0 || a.resetIpMaxPerHour > 20) {
    add(
      "warning",
      "SIGN-UP LIMITS",
      `REGISTER_IP_MAX_PER_HOUR=${a.registerIpMaxPerHour}, POINTS_BONUS_MAX_PER_IP_PER_DAY=${p.bonusMaxPerIpPerDay}, REGISTER_MIN_FILL_SECONDS=${a.registerMinFillSeconds}, PASSWORD_RESET_IP_MAX_PER_HOUR=${a.resetIpMaxPerHour} look like development values (defaults 5 / 3 / 3 / 5)`
    );
  } else add("ok", "SIGN-UP LIMITS", `${a.registerIpMaxPerHour} registrations/IP/hour, ${p.bonusMaxPerIpPerDay} bonuses/IP/day, form ≥ ${a.registerMinFillSeconds}s, ${a.resetIpMaxPerHour} reset requests/IP/hour`);

  add("blocker", "DATABASE", `SQLite file "${config.database.file}" is the development database; the production database is decision D-P2`);
  if (config.mail.driver === "outbox") {
    add("blocker", "MAIL_DRIVER", "outbox: verification, reset, reminder and digest mails stay in email_outbox; set MAIL_DRIVER=brevo with BREVO_API_KEY and MAIL_FROM_ADDRESS (D-P3)");
  } else if (/\.(example|test|local|invalid)$/i.test(config.mail.fromAddress ?? "")) {
    add("blocker", "MAIL_FROM_ADDRESS", `"${config.mail.fromAddress}" is a placeholder; use an address on the domain authenticated in Brevo`);
  } else if (/@(gmail|googlemail|yahoo|ymail|outlook|hotmail|live|icloud|me|aol)\.[a-z.]+$/i.test(config.mail.fromAddress ?? "")) {
    // Fine for a first test; Brevo cannot authenticate a free-mail domain and rewrites the sender to …@…brevosend.com.
    add("blocker", "MAIL_FROM_ADDRESS", `"${config.mail.fromAddress}" is a free-mail address: Brevo rewrites it to a brevosend.com sender and it fails DMARC; use no-reply@<your domain> authenticated in Brevo`);
  } else add("ok", "MAIL_DRIVER", `brevo, from ${config.mail.fromName} <${config.mail.fromAddress}>, ${config.mail.dailyLimit} mails / 24 h`);

  if (/\.(example|test|local|invalid)$/i.test(config.supportEmail)) {
    add("blocker", "SUPPORT_EMAIL", `"${config.supportEmail}" is a placeholder; it is shown to users in security notices (US-63)`);
  } else add("ok", "SUPPORT_EMAIL", config.supportEmail);

  if (env.CLIENT_IP_HEADER === undefined && env.TRUSTED_PROXY_HOPS === undefined) {
    add("warning", "CLIENT_IP_HEADER / TRUSTED_PROXY_HOPS", "left at the default (X-Forwarded-For, 1 proxy); set them to match the real proxy chain or rate limits can be bypassed");
  } else add("ok", "CLIENT_IP_HEADER / TRUSTED_PROXY_HOPS", `${config.clientIp.header}, ${config.clientIp.trustedProxyHops} hop(s)`);

  if (legalPlaceholders.length) {
    const sample = legalPlaceholders.slice(0, 3).join(" ");
    add("blocker", "LEGAL", `${legalPlaceholders.length} open item(s) in the legal pages (src/content/legal/company.ts), e.g. ${sample}; they also need legal review`);
  } else add("ok", "LEGAL", "no open placeholders (legal review still required)");

  if (env.SEED_ADMIN_PASSWORD)add("warning", "SEED_ADMIN_PASSWORD", "still present in the environment; remove it after the first seed");

  return items;
}

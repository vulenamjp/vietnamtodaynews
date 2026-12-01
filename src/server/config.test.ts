import { describe, expect, it } from "vitest";

import { loadConfig } from "@/server/config";

describe("config (A-P6 defaults)", () => {
  it("applies every default from the stories", () => {
    const config = loadConfig({});
    expect(config.auth).toMatchObject({ maxFailedAttempts: 5, lockMinutes: 15, rememberMeDays: 30, passwordResetLinkMinutes: 60 });
    expect(config.plans.renewalReminderDays).toBe(7);
    expect(config.preview).toEqual({ maxChars: 300, divisor: 3 });
    expect(config.trash.retentionDays).toBe(30);
    expect(config.publishing.scheduledMaxDelaySeconds).toBe(60);
    expect(config.contentStore.signedUrlTtlSeconds).toBe(300);
    expect(config.ranking).toEqual({ viewWindowMinutes: 60, topN: 4, refreshMinutes: 10 });
    expect(config.cache.refreshMaxSeconds).toBe(60);
    expect(config.contentStore.signingKey).toBeUndefined();
  });

  it("lets the environment override a default without code changes", () => {
    const config = loadConfig({ SIGNED_URL_TTL_SECONDS: "120", PREVIEW_MAX_CHARS: "250" });
    expect(config.contentStore.signedUrlTtlSeconds).toBe(120);
    expect(config.preview.maxChars).toBe(250);
  });

  it("rejects invalid values with a message naming the variable", () => {
    expect(() => loadConfig({ TRASH_RETENTION_DAYS: "-1" })).toThrow(/TRASH_RETENTION_DAYS/);
    expect(() => loadConfig({ CONTENT_STORE_BASE_URL: "not a url" })).toThrow(/CONTENT_STORE_BASE_URL/);
  });

  it("strips a trailing slash from the content base URL", () => {
    expect(loadConfig({ CONTENT_STORE_BASE_URL: "https://cdn.example/private/" }).contentStore.baseUrl).toBe(
      "https://cdn.example/private"
    );
  });
});

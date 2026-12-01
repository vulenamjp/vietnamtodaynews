import { describe, expect, it } from "vitest";

import { checkProductionReadiness } from "./readiness";

const goodEnv = {
  NODE_ENV: "production",
  CONTENT_SIGNING_KEY: "k3x9q2abZ7mP4nW8rT1vY6uQ0sL5dF2hJ9cB",
  APP_BASE_URL: "https://news.example.com",
  SUPPORT_EMAIL: "support@vietnamtoday.co.jp",
  CLIENT_IP_HEADER: "cf-connecting-ip",
};

const levelOf = (env: Record<string, string | undefined>, key: string) =>
  checkProductionReadiness(env)
    .filter((item) => item.key === key)
    .map((item) => item.level);

describe("checkProductionReadiness", () => {
  it("passes the settings an operator controls when they are set properly", () => {
    for (const key of ["NODE_ENV", "CONTENT_SIGNING_KEY", "APP_BASE_URL", "SUPPORT_EMAIL", "CLIENT_IP_HEADER / TRUSTED_PROXY_HOPS"]) {
      expect(levelOf(goodEnv, key), key).toEqual(["ok"]);
    }
  });

  it("blocks while the legal pages still have placeholders", () => {
    const items = checkProductionReadiness(goodEnv);
    expect(items.find((i) => i.key === "LEGAL")?.level).toBe("blocker");
    expect(checkProductionReadiness(goodEnv, { legalPlaceholders: [] }).find((i) => i.key === "LEGAL")?.level).toBe("ok");
  });

  it("keeps the open decisions D-P1, D-P2 and D-P3 as blockers", () => {
    const blockers = checkProductionReadiness(goodEnv, { legalPlaceholders: [] }).filter((item) => item.level === "blocker").map((item) => item.key);
    expect(blockers).toEqual(["CONTENT_STORE_DRIVER", "DATABASE", "MAIL_DRIVER"]);
  });

  describe("D-P1 buckets (Cloudflare R2)", () => {
    const r2 = {
      ...goodEnv,
      CONTENT_STORE_DRIVER: "s3",
      MEDIA_STORE_DRIVER: "s3",
      S3_ENDPOINT: "https://0123abcd.r2.cloudflarestorage.com",
      S3_ACCESS_KEY_ID: "id",
      S3_SECRET_ACCESS_KEY: "secret",
      S3_CONTENT_BUCKET: "vtn-content",
      S3_MEDIA_BUCKET: "vtn-media",
      MEDIA_BASE_URL: "https://img.news.example.com",
    };

    it("clears the bucket blocker once both stores point at R2", () => {
      expect(levelOf(r2, "CONTENT_STORE_DRIVER")).toEqual(["ok"]);
      expect(levelOf(r2, "MEDIA_STORE_DRIVER")).toEqual(["ok"]);
      const blockers = checkProductionReadiness(r2, { legalPlaceholders: [] }).filter((item) => item.level === "blocker").map((item) => item.key);
      expect(blockers).toEqual(["DATABASE", "MAIL_DRIVER"]);
    });

    it("blocks a local endpoint and warns about r2.dev image URLs", () => {
      expect(levelOf({ ...r2, S3_ENDPOINT: "http://localhost:9000" }, "S3_ENDPOINT")).toEqual(["blocker"]);
      expect(levelOf({ ...r2, MEDIA_BASE_URL: "https://pub-0123.r2.dev" }, "MEDIA_BASE_URL")).toEqual(["warning"]);
    });

    it("refuses a configuration that would put bodies in the public bucket or miss credentials", () => {
      const sameBucket = checkProductionReadiness({ ...r2, S3_CONTENT_BUCKET: "vtn-media" });
      expect(sameBucket).toEqual([expect.objectContaining({ level: "blocker", key: "config", message: expect.stringMatching(/S3_CONTENT_BUCKET: must not be the public image bucket/) })]);
      const noKey = checkProductionReadiness({ ...r2, S3_SECRET_ACCESS_KEY: undefined });
      expect(noKey[0].message).toMatch(/S3_SECRET_ACCESS_KEY/);
      const httpMedia = checkProductionReadiness({ ...r2, MEDIA_BASE_URL: "/media" });
      expect(httpMedia[0].message).toMatch(/MEDIA_BASE_URL/);
    });
  });

  describe("D-P3 mail (Brevo)", () => {
    const brevo = { ...goodEnv, MAIL_DRIVER: "brevo", BREVO_API_KEY: "xkeysib-test", MAIL_FROM_ADDRESS: "no-reply@vietnamtoday.co.jp" };

    it("clears the mail blocker with Brevo and a real sender address", () => {
      expect(levelOf(brevo, "MAIL_DRIVER")).toEqual(["ok"]);
      expect(levelOf({ ...brevo, MAIL_FROM_ADDRESS: "no-reply@vietnamtoday.example" }, "MAIL_FROM_ADDRESS")).toEqual(["blocker"]);
      // A free-mail sender is allowed for testing but blocks the launch.
      expect(levelOf({ ...brevo, MAIL_FROM_ADDRESS: "someone@gmail.com" }, "MAIL_FROM_ADDRESS")).toEqual(["blocker"]);
      expect(levelOf({ ...brevo, MAIL_FROM_ADDRESS: "someone@yahoo.co.jp" }, "MAIL_FROM_ADDRESS")).toEqual(["blocker"]);
    });

    it("refuses Brevo without a key or a sender", () => {
      expect(checkProductionReadiness({ ...brevo, BREVO_API_KEY: undefined })[0].message).toMatch(/BREVO_API_KEY/);
      expect(checkProductionReadiness({ ...brevo, MAIL_FROM_ADDRESS: undefined })[0].message).toMatch(/MAIL_FROM_ADDRESS/);
    });
  });

  it("blocks development values", () => {
    const env = { ...goodEnv, NODE_ENV: "development", CONTENT_SIGNING_KEY: "a".repeat(40), APP_BASE_URL: "http://localhost:3000", SUPPORT_EMAIL: "support@vietnamtoday.example" };
    for (const key of ["NODE_ENV", "CONTENT_SIGNING_KEY", "APP_BASE_URL", "SUPPORT_EMAIL"]) {
      expect(levelOf(env, key), key).toEqual(["blocker"]);
    }
    expect(levelOf({ ...goodEnv, CONTENT_SIGNING_KEY: undefined }, "CONTENT_SIGNING_KEY")).toEqual(["blocker"]);
  });

  it("warns about defaults that depend on the deployment", () => {
    const env = { ...goodEnv, CLIENT_IP_HEADER: undefined, SEED_ADMIN_PASSWORD: "x" };
    expect(levelOf(env, "CLIENT_IP_HEADER / TRUSTED_PROXY_HOPS")).toEqual(["warning"]);
    expect(levelOf(env, "SEED_ADMIN_PASSWORD")).toEqual(["warning"]);
  });

  it("reports an invalid configuration instead of throwing", () => {
    expect(checkProductionReadiness({ ...goodEnv, CONTENT_SIGNING_KEY: "short" })).toEqual([
      expect.objectContaining({ level: "blocker", key: "config" }),
    ]);
  });
});

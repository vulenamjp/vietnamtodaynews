import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { loadConfig, requireSigningKey } from "@/server/config";
import { ContentAccessDeniedError, ContentNotFoundError, LocalContentStore } from "@/server/storage/content-store";
import { createSignedUrl } from "@/server/storage/signing";
import { createTempDir } from "@/server/testing/test-db";

const SECRET = "test-signing-key-0123456789abcdef0123456789";
const BASE_URL = "http://localhost:3000/dev-cdn";
const KEY = "articles/h1/v1.html";
const H1 = "<p>Full body of article H1 — locked paragraph LOCKED-MARKER.</p>";

let temp: ReturnType<typeof createTempDir>;
let clock: Date;
let signed: string[];
let store: LocalContentStore;

beforeEach(async () => {
  temp = createTempDir();
  clock = new Date("2026-11-30T03:00:00Z");
  signed = [];
  store = new LocalContentStore({
    dir: temp.dir,
    baseUrl: BASE_URL,
    secret: SECRET,
    ttlSeconds: 300,
    now: () => clock,
    observer: { onSign: ({ key }) => signed.push(key) },
  });
  await store.put(KEY, H1);
});
afterEach(() => temp.cleanup());

const later = (seconds: number) => new Date(clock.getTime() + seconds * 1000);

describe("US-53 private bucket + signed URL (dev simulation)", () => {
  it("AC-53.01 / AC-53.09 no signature → 403 without content", async () => {
    const result = await store.readSigned(`${BASE_URL}/${KEY}`);
    expect(result).toEqual({ status: 403, reason: "missing" });
  });

  it("AC-53.01 a forged or tampered signature → 403", async () => {
    const url = new URL(store.signUrl(KEY));
    url.searchParams.set("sig", "A".repeat(43));
    expect(await store.readSigned(url.toString())).toEqual({ status: 403, reason: "invalid" });

    // A valid signature for one key does not open another key.
    await store.put("articles/h2/v1.html", "<p>other</p>");
    const other = new URL(store.signUrl(KEY));
    other.pathname = other.pathname.replace("h1", "h2");
    expect((await store.readSigned(other.toString())).status).toBe(403);

    // Extending the expiry invalidates the signature.
    const extended = new URL(store.signUrl(KEY));
    extended.searchParams.set("exp", String(Number(extended.searchParams.get("exp")) + 3600));
    expect((await store.readSigned(extended.toString())).status).toBe(403);
  });

  it("AC-53.02 the server signs URLs that expire 5 minutes after issue and can read within that time", async () => {
    const url = new URL(store.signUrl(KEY));
    expect(Number(url.searchParams.get("exp"))).toBe(clock.getTime() / 1000 + 300);

    clock = later(299);
    expect(await store.readSigned(url.toString())).toEqual({ status: 200, html: H1 });
    clock = later(1); // exactly at expiry: still valid
    expect((await store.readSigned(url.toString())).status).toBe(200);
  });

  it("AC-53.07 / AC-53.09 an expired signed URL is rejected", async () => {
    const url = store.signUrl(KEY);
    clock = later(301);
    expect(await store.readSigned(url)).toEqual({ status: 403, reason: "expired" });
  });

  it("AC-53.05 get() signs and reads in-process and returns only the HTML, never the URL", async () => {
    const html = await store.get(KEY);
    expect(html).toBe(H1);
    expect(html).not.toMatch(/sig=|exp=/);
    expect(signed).toEqual([KEY]);
  });

  it("AC-53.06 signing is observable so a stop in issuance can be checked via the signing log", async () => {
    await store.get(KEY);
    await store.get(KEY);
    expect(signed).toHaveLength(2);
  });

  it("a valid signature for a missing object → 404, get() → ContentNotFoundError", async () => {
    expect((await store.readSigned(store.signUrl("articles/none/v1.html"))).status).toBe(404);
    await expect(store.get("articles/none/v1.html")).rejects.toBeInstanceOf(ContentNotFoundError);
  });

  it("a URL for another origin is refused", async () => {
    const url = createSignedUrl({ baseUrl: "https://evil.example/dev-cdn", key: KEY, secret: SECRET, ttlSeconds: 300, now: clock });
    expect((await store.readSigned(url.url)).status).toBe(403);
  });

  it("rejects keys that try to escape the bucket folder", async () => {
    await expect(store.put("../outside.html", "x")).rejects.toThrow(/Invalid content key/);
    await expect(store.put("articles/../../x.html", "x")).rejects.toThrow(/Invalid content key/);
    expect(await store.readByKey("../../etc/passwd", "1", "x")).toEqual({ status: 403, reason: "malformed" });
  });

  it("AC-50.03 put / get / delete by key", async () => {
    await store.put("articles/a/b.html", "<p>b</p>");
    expect(await store.exists("articles/a/b.html")).toBe(true);
    expect(await store.get("articles/a/b.html")).toBe("<p>b</p>");
    await store.delete("articles/a/b.html");
    expect(await store.exists("articles/a/b.html")).toBe(false);
  });

  it("a get() failure on a bad signature surfaces as ContentAccessDeniedError", async () => {
    // Sign with a clock far in the past so the URL is already expired when read.
    let calls = 0;
    const skewed = new LocalContentStore({
      dir: temp.dir,
      baseUrl: BASE_URL,
      secret: SECRET,
      ttlSeconds: 300,
      now: () => (calls++ === 0 ? new Date(0) : clock),
    });
    await expect(skewed.get(KEY)).rejects.toBeInstanceOf(ContentAccessDeniedError);
  });
});

describe("AC-53.03 the signing key comes from configuration only", () => {
  it("throws instead of falling back to a default key", () => {
    const config = loadConfig({});
    expect(() => requireSigningKey(config)).toThrow(/CONTENT_SIGNING_KEY/);
  });

  it("rejects a short key", () => {
    expect(() => loadConfig({ CONTENT_SIGNING_KEY: "short" })).toThrow(/at least 32/);
  });

  it("uses the key from the environment", () => {
    expect(requireSigningKey(loadConfig({ CONTENT_SIGNING_KEY: SECRET }))).toBe(SECRET);
  });
});

import { AwsV4Signer } from "aws4fetch";
import { beforeEach, describe, expect, it } from "vitest";

import { ContentAccessDeniedError, ContentNotFoundError } from "@/server/storage/content-store";
import { S3Bucket, S3ContentStore, S3MediaStore, StorageRequestError } from "@/server/storage/s3";

/**
 * A fake S3 endpoint that checks requests the way R2 does: header-signed
 * requests and presigned URLs must carry a valid SigV4 signature for this
 * secret, and a presigned URL is refused after X-Amz-Expires.
 */
const ENDPOINT = "https://acct.r2.cloudflarestorage.com";
const ACCESS_KEY = "AKIDTEST";
const SECRET = "s3cr3t-test-key";

type Stored = { body: Uint8Array; headers: Record<string, string> };

function fakeS3(clock: () => Date) {
  const objects = new Map<string, Stored>();
  const requests: Request[] = [];
  const reSign = (init: { url: string; method: string; headers?: Headers; signQuery?: boolean; datetime: string }) =>
    new AwsV4Signer({ ...init, accessKeyId: ACCESS_KEY, secretAccessKey: SECRET, service: "s3", region: "auto" }).sign();

  async function handle(input: string, init: RequestInit = {}): Promise<Response> {
    // Like R2: a streamed body goes out without Content-Length and is refused.
    if (init.body instanceof ReadableStream) return new Response("MissingContentLength", { status: 411 });
    const request = new Request(input, init);
    requests.push(request.clone());
    const url = new URL(request.url);
    const [, bucket, ...rest] = url.pathname.split("/");
    const id = `${bucket}/${rest.join("/")}`;

    const presigned = url.searchParams.get("X-Amz-Signature");
    if (presigned) {
      const datetime = url.searchParams.get("X-Amz-Date")!;
      const unsigned = new URL(url);
      unsigned.searchParams.delete("X-Amz-Signature");
      const expected = (await reSign({ url: unsigned.toString(), method: request.method, signQuery: true, datetime })).url.searchParams.get("X-Amz-Signature");
      if (expected !== presigned) return new Response("SignatureDoesNotMatch", { status: 403 });
      const issued = Date.parse(datetime.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/, "$1-$2-$3T$4:$5:$6Z"));
      if (clock().getTime() > issued + Number(url.searchParams.get("X-Amz-Expires")) * 1000) return new Response("Request has expired", { status: 403 });
    } else {
      const auth = request.headers.get("authorization");
      if (!auth) return new Response("AccessDenied", { status: 403 });
      const headers = new Headers(request.headers);
      headers.delete("authorization");
      const again = await reSign({ url: request.url, method: request.method, headers, datetime: request.headers.get("x-amz-date")! });
      if (again.headers.get("authorization") !== auth) return new Response("SignatureDoesNotMatch", { status: 403 });
    }

    const stored = objects.get(id);
    switch (request.method) {
      case "PUT":
        objects.set(id, { body: new Uint8Array(await request.arrayBuffer()), headers: Object.fromEntries(request.headers) });
        return new Response(null, { status: 200 });
      case "DELETE":
        objects.delete(id);
        return new Response(null, { status: 204 });
      case "HEAD":
        return new Response(null, { status: stored ? 200 : 404 });
      default:
        return stored ? new Response(Buffer.from(stored.body), { status: 200, headers: { "content-type": stored.headers["content-type"] } }) : new Response("NoSuchKey", { status: 404 });
    }
  }
  return { handle, objects, requests };
}

let clock: Date;
let s3: ReturnType<typeof fakeS3>;
const bucketNamed = (bucket: string, secret = SECRET) =>
  new S3Bucket({ endpoint: ENDPOINT, region: "auto", accessKeyId: ACCESS_KEY, secretAccessKey: secret, bucket, fetch: s3.handle, now: () => clock });

beforeEach(() => {
  clock = new Date("2026-12-01T03:00:00Z");
  s3 = fakeS3(() => clock);
});

describe("S3ContentStore (private R2 bucket, US-53)", () => {
  const KEY = "articles/a1/v1.html";
  const HTML = "<p>本文 LOCKED-MARKER</p>";

  it("AC-50.03 put / get / exists / delete by key", async () => {
    const store = new S3ContentStore({ bucket: bucketNamed("vtn-content"), ttlSeconds: 300 });
    await store.put(KEY, HTML);
    expect(s3.objects.get(`vtn-content/${KEY}`)?.headers).toMatchObject({ "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store" });
    expect(await store.exists(KEY)).toBe(true);
    expect(await store.get(KEY)).toBe(HTML);
    await store.delete(KEY);
    expect(await store.exists(KEY)).toBe(false);
    await expect(store.delete(KEY)).resolves.toBeUndefined();
  });

  it("AC-53.02 / AC-53.05 get() reads through a presigned URL that lives 5 minutes and returns only the HTML", async () => {
    const signed: Date[] = [];
    const store = new S3ContentStore({ bucket: bucketNamed("vtn-content"), ttlSeconds: 300, observer: { onSign: ({ expiresAt }) => signed.push(expiresAt) } });
    await store.put(KEY, HTML);
    s3.requests.length = 0;

    const html = await store.get(KEY);
    expect(html).toBe(HTML);
    expect(html).not.toMatch(/X-Amz-/);
    const read = new URL(s3.requests[0].url);
    expect(read.searchParams.get("X-Amz-Expires")).toBe("300");
    expect(read.searchParams.get("X-Amz-Signature")).toMatch(/^[0-9a-f]{64}$/);
    expect(s3.requests[0].headers.get("authorization")).toBeNull();
    expect(signed).toEqual([new Date(clock.getTime() + 300_000)]);
  });

  it("AC-53.01 / AC-53.07 the bucket refuses an unsigned, tampered or expired URL", async () => {
    const bucket = bucketNamed("vtn-content");
    await new S3ContentStore({ bucket, ttlSeconds: 300 }).put(KEY, HTML);
    const { url } = await bucket.presignGet(KEY, 300);

    expect((await s3.handle(url.split("?")[0])).status).toBe(403);
    const otherKey = url.replace("/a1/", "/a2/");
    expect((await s3.handle(otherKey)).status).toBe(403);
    const longer = url.replace("X-Amz-Expires=300", "X-Amz-Expires=86400");
    expect((await s3.handle(longer)).status).toBe(403);

    clock = new Date(clock.getTime() + 300_000);
    expect((await s3.handle(url)).status).toBe(200);
    clock = new Date(clock.getTime() + 1000);
    expect((await s3.handle(url)).status).toBe(403);
  });

  it("maps 404 to ContentNotFoundError and 403 (e.g. wrong key) to ContentAccessDeniedError", async () => {
    await expect(new S3ContentStore({ bucket: bucketNamed("vtn-content"), ttlSeconds: 300 }).get("articles/none/v1.html")).rejects.toBeInstanceOf(ContentNotFoundError);
    const wrongSecret = new S3ContentStore({ bucket: bucketNamed("vtn-content", "wrong"), ttlSeconds: 300 });
    await expect(wrongSecret.get(KEY)).rejects.toBeInstanceOf(ContentAccessDeniedError);
    const error = await wrongSecret.put(KEY, HTML).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(StorageRequestError);
    expect((error as Error).message).not.toContain("SignatureDoesNotMatch");
  });

  it("rejects keys that are not plain object paths", async () => {
    const store = new S3ContentStore({ bucket: bucketNamed("vtn-content"), ttlSeconds: 300 });
    await expect(store.put("../other-bucket/x.html", "x")).rejects.toThrow(/Invalid content key/);
    await expect(store.get("articles/a b.html")).rejects.toThrow(/Invalid content key/);
  });
});

describe("S3MediaStore (public R2 bucket, DEC-22)", () => {
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
  const store = () => new S3MediaStore({ bucket: bucketNamed("vtn-media"), baseUrl: "https://img.news.example.com", legacyBaseUrls: ["/media"] });

  it("stores content-addressed objects once, with immutable caching, and serves them from the public URL", async () => {
    const media = store();
    const key = await media.put(PNG, "image/png");
    expect(key).toMatch(/^images\/[0-9a-f]{32}\.png$/);
    expect(await media.put(PNG, "image/png")).toBe(key);
    expect(s3.requests.filter((r) => r.method === "PUT")).toHaveLength(1);
    expect(s3.objects.get(`vtn-media/${key}`)?.headers).toMatchObject({ "content-type": "image/png", "cache-control": "public, max-age=31536000, immutable" });
    expect(await media.read(key)).toEqual(PNG);
    expect(media.urlFor(key)).toBe(`https://img.news.example.com/${key}`);
  });

  it("recognises its own URLs and the old /media URLs, nothing else", () => {
    const media = store();
    expect(media.keyFromUrl("https://img.news.example.com/images/abc.png")).toBe("images/abc.png");
    expect(media.keyFromUrl("/media/images/abc.png")).toBe("images/abc.png");
    expect(media.keyFromUrl("https://evil.example/images/abc.png")).toBeNull();
    expect(media.keyFromUrl("https://img.news.example.com/../x.png")).toBeNull();
  });

  it("uploads a real-sized image with its bytes as the body, not a stream (R2 needs Content-Length)", async () => {
    const big = new Uint8Array(200_000);
    big.set(PNG);
    const media = store();
    const key = await media.put(big, "image/png");
    expect(await media.read(key)).toEqual(big);
  });

  it("read of a missing image is null; delete is idempotent", async () => {
    const media = store();
    expect(await media.read("images/none.png")).toBeNull();
    await expect(media.delete("images/none.png")).resolves.toBeUndefined();
  });
});

import "./load-env";

import { getLocalContentStore } from "@/server/storage";

/**
 * `npm run check:dev-cdn` — smoke test of the simulated private bucket over
 * HTTP (AC-53.01, AC-53.09). Requires `npm run dev` on CONTENT_STORE_BASE_URL.
 */
async function main() {
  const store = getLocalContentStore();
  const key = "smoke/check-dev-cdn.html";
  await store.put(key, "<p>smoke</p>");

  const signed = store.signUrl(key);
  const unsigned = signed.split("?")[0];
  const tampered = signed.replace(/sig=[^&]+/, "sig=" + "A".repeat(43));
  const expired = signed.replace(/exp=\d+/, "exp=1");

  const cases: [string, string, number][] = [
    ["no signature", unsigned, 403],
    ["tampered signature", tampered, 403],
    ["expired / altered expiry", expired, 403],
    ["valid signature", signed, 200],
  ];

  let failed = 0;
  for (const [name, url, expected] of cases) {
    const response = await fetch(url);
    const body = await response.text();
    const ok = response.status === expected && (expected === 200 ? body === "<p>smoke</p>" : !body.includes("smoke"));
    if (!ok) failed++;
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}: HTTP ${response.status} (expected ${expected}), cache-control=${response.headers.get("cache-control")}`);
  }
  await store.delete(key);
  // exitCode, not exit(): exiting while fetch sockets are still closing crashes libuv on Windows.
  process.exitCode = failed ? 1 : 0;
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 2;
});

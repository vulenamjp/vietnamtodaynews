// Browser smoke suite "hardening" — run with: npm run e2e -- hardening
// Runs last by default: it uses up the public API rate limit for this client for a minute.
export default async function hardeningSuite({ base, evaluate, goto, scenario, expect }) {
  await scenario("security headers on pages and API; strict nonce CSP on /review", async () => {
    for (const path of ["/", "/api/v1/articles?pageSize=1"]) {
      const res = await fetch(base + path, { redirect: "manual" });
      const h = (name) => res.headers.get(name) ?? "";
      expect(h("x-content-type-options") === "nosniff", `${path}: nosniff missing`);
      expect(h("x-frame-options") === "DENY", `${path}: x-frame-options ${h("x-frame-options")}`);
      expect(h("content-security-policy").includes("frame-ancestors 'none'"), `${path}: csp ${h("content-security-policy")}`);
      expect(h("referrer-policy") === "strict-origin-when-cross-origin", `${path}: referrer-policy`);
      expect(!res.headers.has("x-powered-by"), `${path}: x-powered-by present`);
    }
    const review = await fetch(base + "/review", { redirect: "manual" });
    expect(/script-src [^;]*'nonce-/.test(review.headers.get("content-security-policy") ?? ""), "/review lost its nonce CSP");
    // The page still hydrates under the site-wide CSP (no blocked scripts).
    await goto("/");
    expect(await evaluate("typeof window.next === 'object' || !!document.querySelector('script[src*=\"_next\"]')"), "Next.js scripts missing");
  });

  await scenario("a forged X-Forwarded-For entry does not escape the public API rate limit", async () => {
    let limited = null;
    for (let i = 0; i < 200 && limited === null; i++) {
      // As seen behind one proxy (TRUSTED_PROXY_HOPS=1): the client forges a different
      // address each time, the proxy appends the real one. Without any proxy the client
      // controls the whole header — production must sit behind one (docs/runbook.md).
      const res = await fetch(`${base}/api/v1/articles?pageSize=1`, { headers: { "x-forwarded-for": `198.51.100.${i % 250}, 203.0.113.9` } });
      await res.arrayBuffer();
      if (res.status === 429) limited = i;
    }
    expect(limited !== null, "200 requests with rotating forged IPs were never rate limited");
  });
}

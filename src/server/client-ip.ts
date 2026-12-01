/**
 * Resolves the client IP from request headers without trusting what the
 * client itself can write.
 *
 * X-Forwarded-For is a list every proxy appends to, so only the right-hand
 * end is trustworthy: with N trusted proxies the client address is the Nth
 * entry from the right. Anything further left was sent by the client and is
 * ignored. Next.js fills the header with the socket address only when it is
 * absent, so without a proxy a client can still set it — production must run
 * behind a proxy (see docs/runbook.md).
 *
 * Other headers (cf-connecting-ip, x-real-ip, …) are taken as-is: they are
 * only safe when the proxy overwrites them.
 */

const IP_SHAPE = /^[0-9a-f:.]{2,45}$/i;

export type ClientIpConfig = { header: string; trustedProxyHops: number };

export function pickClientIp(get: (name: string) => string | null, config: ClientIpConfig): string | null {
  const raw = get(config.header);
  if (!raw) return null;
  let candidate: string | undefined;
  if (config.header === "x-forwarded-for") {
    const entries = raw
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);
    candidate = entries[Math.max(0, entries.length - config.trustedProxyHops)];
  } else {
    candidate = raw.trim();
  }
  if (!candidate) return null;
  // "[::1]:1234" / "1.2.3.4:5678" forms some proxies emit.
  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(candidate);
  if (bracketed) candidate = bracketed[1];
  else if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(candidate)) candidate = candidate.replace(/:\d+$/, "");
  // Garbage never becomes a rate-limit key or an audit entry.
  return IP_SHAPE.test(candidate) ? candidate.toLowerCase() : null;
}

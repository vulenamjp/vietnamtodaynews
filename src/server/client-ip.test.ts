import { describe, expect, it } from "vitest";

import { pickClientIp } from "./client-ip";

const headers = (values: Record<string, string>) => (name: string) => values[name] ?? null;
const xff = (hops: number) => ({ header: "x-forwarded-for", trustedProxyHops: hops });

describe("pickClientIp", () => {
  it("takes the address the trusted proxy appended, not the one the client sent", () => {
    // Client forged "6.6.6.6"; the single load balancer appended the real address.
    expect(pickClientIp(headers({ "x-forwarded-for": "6.6.6.6, 203.0.113.7" }), xff(1))).toBe("203.0.113.7");
  });

  it("skips one more entry per extra proxy", () => {
    expect(pickClientIp(headers({ "x-forwarded-for": "6.6.6.6, 203.0.113.7, 10.0.0.2" }), xff(2))).toBe("203.0.113.7");
  });

  it("uses the leftmost entry when there are fewer entries than hops", () => {
    expect(pickClientIp(headers({ "x-forwarded-for": "203.0.113.7" }), xff(3))).toBe("203.0.113.7");
  });

  it("reads a proxy-set header as-is when configured", () => {
    const config = { header: "cf-connecting-ip", trustedProxyHops: 1 };
    expect(pickClientIp(headers({ "cf-connecting-ip": "2001:DB8::1", "x-forwarded-for": "6.6.6.6" }), config)).toBe("2001:db8::1");
  });

  it("strips ports and IPv6 brackets", () => {
    expect(pickClientIp(headers({ "x-forwarded-for": "203.0.113.7:51234" }), xff(1))).toBe("203.0.113.7");
    expect(pickClientIp(headers({ "x-forwarded-for": "[::1]:3000" }), xff(1))).toBe("::1");
  });

  it("returns null for a missing header or a value that is not an address", () => {
    expect(pickClientIp(headers({}), xff(1))).toBeNull();
    expect(pickClientIp(headers({ "x-forwarded-for": "<script>, unknown" }), xff(1))).toBeNull();
    expect(pickClientIp(headers({ "x-forwarded-for": " , " }), xff(1))).toBeNull();
  });
});

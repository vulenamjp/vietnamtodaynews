import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

/**
 * Security headers for every response (hardening).
 *
 * The site-wide CSP leaves script-src open on purpose: a nonce would force
 * every page to render dynamically and defeat the public page cache (D-A8).
 * Article HTML is sanitized on save instead, and /review (unpublished
 * content shown to staff) gets the strict nonce CSP from src/proxy.ts on top
 * of this one — browsers enforce both.
 */
const siteCsp = [
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isProd ? ["upgrade-insecure-requests"] : []),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: siteCsp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  // Only over HTTPS in production; a dev host must stay reachable over http.
  ...(isProd ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }] : []),
];

/** The public image bucket's domain (MEDIA_BASE_URL, D-P1), so next/image may load from it. */
const mediaPattern = (() => {
  try {
    const url = new URL(process.env.MEDIA_BASE_URL ?? "");
    return [{ protocol: "https" as const, hostname: url.hostname, pathname: `${url.pathname.replace(/\/+$/, "")}/**` }];
  } catch {
    return []; // a path such as /media: same origin, nothing to allow
  }
})();

const nextConfig: NextConfig = {
  reactCompiler: true,
  // NewsImage optimizes only images from these hosts; any other https cover URL is shown as is.
  env: { NEXT_PUBLIC_IMAGE_HOSTS: mediaPattern.map((p) => p.hostname).join(",") },
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  images: {
    // Article images come from the public media store; demo photographs are local files in public/demo.
    remotePatterns: [...mediaPattern],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

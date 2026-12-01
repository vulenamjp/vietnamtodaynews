import type { MetadataRoute } from "next";

import { getConfig } from "@/server/config";

/** Crawlers may read the public site; private and editorial areas are excluded. */
export default function robots(): MetadataRoute.Robots {
  const base = getConfig().appBaseUrl;
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/editor", "/review", "/account", "/api", "/dev", "/dev-cdn", "/login", "/register"] }],
    sitemap: [`${base}/sitemap.xml`, `${base}/news-sitemap.xml`],
  };
}

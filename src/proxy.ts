import { NextResponse, type NextRequest } from "next/server";

/**
 * Content Security Policy for the editorial preview (AC-31.06).
 *
 * Article HTML is sanitized on save, but the preview page shows unpublished
 * content to privileged users, so it also gets a nonce-based CSP: only
 * scripts carrying this request's nonce run. Inline <script> and inline
 * event handlers (onclick=…) in article content are blocked by the browser.
 * Next.js reads the nonce from the request header and applies it to its own
 * scripts.
 */
export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const isDev = process.env.NODE_ENV !== "production";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    // Styles are not a script-execution vector; components set inline styles.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src 'self'${isDev ? " ws: wss:" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: ["/review/:path*"],
};

import "server-only";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { anonymous, type Actor, type UserActor } from "@/server/auth/actor";
import { resolveSession, type IssuedSession } from "@/server/auth/sessions";
import { needsTermsConsent } from "@/server/auth/terms";
import { pickClientIp } from "@/server/client-ip";
import { getConfig } from "@/server/config";
import { makeContext, type ServiceContext } from "@/server/context";
import { getDb } from "@/server/db/client";
import type { Role } from "@/server/db/schema";
import { createMailer } from "@/server/mail/mailer";

/**
 * Glue between Next.js requests and the services: builds the per-request
 * context, resolves the session cookie to a fresh user row, and sets / clears
 * the cookie. Nothing here makes authorization decisions — services do.
 */

export const SESSION_COOKIE = "vtn_session";

async function clientIp(): Promise<string | null> {
  const h = await headers();
  return pickClientIp((name) => h.get(name), getConfig().clientIp);
}

export async function getRequestContext(): Promise<ServiceContext> {
  const db = getDb();
  const h = await headers();
  if (getConfig().env === "production" && !warnedAboutMail) {
    warnedAboutMail = true;
    console.warn("No mail provider is configured (decision D-P3); outgoing mail is stored in email_outbox only.");
  }
  return makeContext({
    db,
    now: new Date(),
    mailer: createMailer(db),
    ip: await clientIp(),
    userAgent: h.get("user-agent"),
  });
}
let warnedAboutMail = false;

/** The caller of this request, resolved once per render pass. */
export const getCurrentActor = cache(async (): Promise<Actor> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const resolved = resolveSession(getDb(), token, new Date());
  return resolved ? { kind: "user", user: resolved.user, sessionId: resolved.session.id } : anonymous;
});

export async function setSessionCookie(session: IssuedSession) {
  (await cookies()).set(SESSION_COOKIE, session.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: getConfig().env === "production",
    path: "/",
    // Remember-me: persistent cookie (AC-01.10). Otherwise a browser-session cookie (AC-01.11).
    ...(session.remember ? { expires: session.expiresAt } : {}),
  });
}

export async function clearSessionCookie() {
  (await cookies()).delete(SESSION_COOKIE);
}

/** Only same-site relative paths are accepted as post-login destinations. */
export function safeNextPath(value: unknown, fallback = "/"): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) {
    return fallback;
  }
  return value;
}

/** For pages: signed-in user or redirect to /login (and to the forced password change, AC-15.08). */
export async function requirePageUser(currentPath: string): Promise<UserActor> {
  const actor = await getCurrentActor();
  if (actor.kind === "anonymous") redirect(`/login?next=${encodeURIComponent(currentPath)}`);
  if (actor.user.mustChangePassword && currentPath !== "/account/password") redirect("/account/password");
  // Re-consent after a terms change; leaving (退会) stays possible without agreeing.
  if (needsTermsConsent(actor.user) && !TERMS_GATE_EXEMPT.some((p) => currentPath === p || currentPath.startsWith(`${p}?`))) {
    redirect(`/terms/accept?next=${encodeURIComponent(currentPath)}`);
  }
  return actor;
}

/** Pages a member who has not accepted the current terms can still open. */
const TERMS_GATE_EXEMPT = ["/terms/accept", "/account/delete", "/account/deleted", "/account/password"];

/** For admin pages: anonymous → login; signed in without one of `roles` → false (page renders a 403 notice). */
export async function requirePageRoles(currentPath: string, roles: readonly Role[]) {
  const actor = await requirePageUser(currentPath);
  return { actor, allowed: roles.includes(actor.user.role) };
}

/**
 * Which mailbox an address really reaches, for abuse checks only — accounts
 * keep the address exactly as typed (lower-cased), so `name+news@…` still
 * works for readers who filter their mail.
 *
 * - `+tag` is dropped for every domain (sub-addressing).
 * - Gmail ignores dots and treats googlemail.com as gmail.com.
 */
export function canonicalEmail(email: string): string {
  const lower = email.trim().toLowerCase();
  const at = lower.lastIndexOf("@");
  if (at <= 0) return lower;
  let local = lower.slice(0, at);
  let domain = lower.slice(at + 1);
  const plus = local.indexOf("+");
  if (plus > 0) local = local.slice(0, plus);
  if (domain === "googlemail.com") domain = "gmail.com";
  if (domain === "gmail.com") local = local.replaceAll(".", "");
  return `${local}@${domain}`;
}

/**
 * Well-known throwaway-mailbox services. Not exhaustive: it only removes the
 * cheapest way to farm sign-up bonuses. Registration itself stays open.
 */
const disposableDomains = new Set([
  "10minutemail.com",
  "1secmail.com",
  "burnermail.io",
  "discard.email",
  "dispostable.com",
  "emailondeck.com",
  "fakeinbox.com",
  "getnada.com",
  "grr.la",
  "guerrillamail.com",
  "guerrillamailblock.com",
  "inboxkitten.com",
  "mailinator.com",
  "maildrop.cc",
  "mailnesia.com",
  "mailpoof.com",
  "mintemail.com",
  "moakt.com",
  "mohmal.com",
  "mytemp.email",
  "sharklasers.com",
  "spam4.me",
  "temp-mail.org",
  "tempmail.dev",
  "tempmailo.com",
  "tempr.email",
  "throwawaymail.com",
  "trashmail.com",
  "yopmail.com",
]);

export function isDisposableEmail(email: string): boolean {
  const domain = email.trim().toLowerCase().split("@").pop() ?? "";
  return disposableDomains.has(domain) || [...disposableDomains].some((d) => domain.endsWith(`.${d}`));
}

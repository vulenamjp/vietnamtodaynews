import "server-only";

/**
 * Brevo transactional e-mail API (D-P3): POST {base}/smtp/email with the
 * `api-key` header. Only the server calls it; the key never reaches a client.
 */

export type BrevoOptions = {
  apiKey: string;
  baseUrl: string;
  from: { email: string; name: string };
  replyTo?: string;
  timeoutMs?: number;
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
};

export type BrevoMail = { to: string; subject: string; text: string; headers?: Record<string, string> };

/**
 * - `sent`: accepted by Brevo.
 * - `retry`: temporary (429, 5xx, network, timeout): try again later.
 * - `rejected`: this mail can never be sent as is (400: bad address, …).
 * - `auth`: the key or the account is refused (401/403): stop sending for a while.
 */
export type BrevoResult =
  | { kind: "sent"; messageId: string | null }
  | { kind: "retry" | "rejected" | "auth"; error: string };

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The plain-text mail as simple HTML: same text, links clickable, line breaks kept. */
export function textToHtml(text: string): string {
  const body = escapeHtml(text).replace(/https?:\/\/[^\s<]+/g, (url) => `<a href="${url}">${url}</a>`);
  return `<!doctype html><html lang="ja"><body><div style="font-family:sans-serif;font-size:14px;line-height:1.7;white-space:pre-wrap">${body}</div></body></html>`;
}

export async function sendViaBrevo(mail: BrevoMail, options: BrevoOptions): Promise<BrevoResult> {
  const body = {
    sender: options.from,
    to: [{ email: mail.to }],
    subject: mail.subject,
    textContent: mail.text,
    htmlContent: textToHtml(mail.text),
    ...(options.replyTo ? { replyTo: { email: options.replyTo } } : {}),
    ...(mail.headers && Object.keys(mail.headers).length ? { headers: mail.headers } : {}),
  };
  let response: Response;
  try {
    response = await (options.fetch ?? fetch)(`${options.baseUrl}/smtp/email`, {
      method: "POST",
      headers: { "api-key": options.apiKey, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(options.timeoutMs ?? 15_000),
    });
  } catch (error) {
    return { kind: "retry", error: error instanceof Error && error.name === "TimeoutError" ? "timeout" : `network: ${error instanceof Error ? error.message : String(error)}` };
  }

  let detail = "";
  let code = "";
  let messageId: string | null = null;
  try {
    const json = (await response.json()) as { messageId?: string; code?: string; message?: string };
    messageId = json.messageId ?? null;
    code = json.code ?? "";
    detail = [json.code, json.message].filter(Boolean).join(": ");
  } catch {
    // Empty or non-JSON body.
  }
  const error = `HTTP ${response.status}${detail ? ` ${detail}` : ""}`.slice(0, 300);

  if (response.status === 201 || response.status === 202) return { kind: "sent", messageId };
  if (response.status === 401 || response.status === 403 || code === "unauthorized") return { kind: "auth", error };
  // Out of sending credits (e.g. the free plan's daily quota): the same mail can go later.
  if (response.status === 429 || response.status >= 500 || code === "not_enough_credits") return { kind: "retry", error };
  return { kind: "rejected", error };
}

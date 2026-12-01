import { unsubscribeWithSignature } from "@/server/digest/digest";
import { getRequestContext } from "@/server/request";

/**
 * RFC 8058 one-click unsubscribe (`List-Unsubscribe-Post`), called by mail
 * clients without cookies (US-67, AC-67.04). The signature is the credential.
 */
export async function POST(request: Request) {
  const url = new URL(request.url);
  const ok = unsubscribeWithSignature(await getRequestContext(), url.searchParams.get("u") ?? "", url.searchParams.get("s") ?? "");
  return new Response(ok ? "Unsubscribed" : "Invalid link", { status: ok ? 200 : 400, headers: { "Cache-Control": "no-store" } });
}

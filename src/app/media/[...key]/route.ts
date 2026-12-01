import { getMediaStore } from "@/server/storage";
import { contentTypeForKey } from "@/server/storage/media-store";

/**
 * Public article images (DEC-22, AC-20.07): no signature, cacheable by any
 * CDN. Keys are content hashes, so a URL's bytes never change.
 */
export async function GET(_request: Request, ctx: RouteContext<"/media/[...key]">) {
  const key = (await ctx.params).key.join("/");
  const type = contentTypeForKey(key);
  const bytes = type ? await getMediaStore().read(key) : null;
  if (!type || !bytes) return new Response("Not Found", { status: 404 });

  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": type,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}

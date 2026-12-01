"use client";

import { useState } from "react";

import { ImageFallback } from "@/components/news/news-image";

/**
 * The article's main image. Public CDN media of arbitrary size, so a plain
 * <img>; if it cannot load, the frame keeps its 16:9 shape and shows the
 * masthead instead of a blank box with the alt text.
 */
export function CoverImage({ url, alt }: { url: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-sm bg-surface-container">
      {failed ? (
        <ImageFallback alt={alt} />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- public CDN media of arbitrary size
        <img src={url} alt={alt} className="size-full object-cover" onError={() => setFailed(true)} />
      )}
    </div>
  );
}

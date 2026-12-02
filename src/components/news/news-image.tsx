"use client";

import Image from "next/image";
import { useState } from "react";

import { cn } from "@/lib/utils";
import { images, siteName, type ImageKey } from "@/lib/news-data";

type NewsImageProps = {
  /** A key of the mock image set, or a real image URL (public CDN / `/media/...`). */
  image: ImageKey | string;
  alt: string;
  /** Sizing / aspect classes, e.g. "aspect-video w-full" or "h-16 w-24 shrink-0" */
  className?: string;
  /** Responsive `sizes` hint for next/image */
  sizes?: string;
  priority?: boolean;
};

const resolve = (image: ImageKey | string): string => (image in images ? images[image as ImageKey] : image);

const optimizableHosts = new Set((process.env.NEXT_PUBLIC_IMAGE_HOSTS ?? "").split(",").filter(Boolean));

/**
 * next/image may only optimize local files and hosts listed in remotePatterns.
 * Uploaded `/media/...` files skip it on purpose, and editors may also set any
 * https cover URL (e.g. a stock photo), which would otherwise throw at render.
 */
function skipOptimization(src: string): boolean {
  if (src.startsWith("/media/")) return true;
  if (!/^https?:\/\//i.test(src)) return false;
  try {
    return !optimizableHosts.has(new URL(src).hostname);
  } catch {
    return true;
  }
}

/**
 * Editorial image frame: fills its parent box, crops with object-cover,
 * and keeps the 2px broadsheet corner. Uploaded media (`/media/...`) is
 * already content-addressed and served with long caching, so it is used as is.
 * A missing or broken image shows a quiet branded frame, never the alt text.
 */
export function NewsImage({ image, alt, className, sizes = "100vw", priority }: NewsImageProps) {
  const src = resolve(image);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const failed = !src || failedSrc === src;
  return (
    <div className={cn("relative overflow-hidden rounded-sm bg-surface-container", className)}>
      {failed ? (
        <ImageFallback alt={alt} />
      ) : (
        <Image
          src={src}
          alt={alt}
          fill
          sizes={sizes}
          priority={priority}
          unoptimized={skipOptimization(src)}
          className="object-cover"
          onError={() => setFailedSrc(src)}
        />
      )}
    </div>
  );
}

/** Stand-in for an image that could not load: the masthead in muted ink on the surface colour. */
export function ImageFallback({ alt, className }: { alt: string; className?: string }) {
  return (
    <div role="img" aria-label={alt} className={cn("absolute inset-0 flex items-center justify-center bg-surface-container p-gutter-sm [container-type:inline-size]", className)}>
      <span aria-hidden="true" className="text-center font-display text-[clamp(10px,12cqw,22px)] leading-tight text-outline-variant">
        {siteName}
      </span>
    </div>
  );
}

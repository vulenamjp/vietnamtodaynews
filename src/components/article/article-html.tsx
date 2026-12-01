"use client";

import { useReader } from "@/components/article/reader-context";
import { cn } from "@/lib/utils";

/**
 * Renders article HTML that the server has already sanitized (and, for
 * readers without full rights, already cut to the preview — the locked part
 * is never sent). Follows the 標準 / 大 font-size switch.
 */
export function ArticleHtml({ html, className }: { html: string; className?: string }) {
  const { fontSize } = useReader();
  return (
    <div
      className={cn(
        "article-prose font-body text-foreground",
        fontSize === "lg" ? "text-body-lg lg:text-title-lg" : "text-body-md lg:text-body-lg",
        className
      )}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

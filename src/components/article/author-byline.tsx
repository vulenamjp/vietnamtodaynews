"use client";

import { useState } from "react";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import type { Article } from "@/lib/news-data";
import { cn } from "@/lib/utils";

/** Reporter credit with a follow toggle. */
export function AuthorByline({ byline }: { byline: Article["byline"] }) {
  const [following, setFollowing] = useState(false);

  return (
    <div className="flex items-center justify-between gap-gutter-md border-t border-border pt-gutter-md">
      <div className="flex min-w-0 items-center gap-gutter-sm">
        <Avatar className="size-9 lg:size-10">
          <AvatarFallback className="bg-primary font-label text-label-lg text-primary-foreground">
            {byline.initial}
          </AvatarFallback>
        </Avatar>
        <div className="flex min-w-0 flex-col">
          <span className="font-title text-title-md text-foreground lg:font-title">{byline.name}</span>
          <span className="font-label text-label-md text-on-surface-variant">{byline.beat}</span>
        </div>
      </div>
      <Button
        type="button"
        variant={following ? "default" : "outline"}
        size="sm"
        aria-pressed={following}
        onClick={() => setFollowing((value) => !value)}
        className={cn("h-8 shrink-0 px-gutter-md font-label text-label-md", !following && "text-primary")}
      >
        {following ? "フォロー中" : "記者をフォロー"}
      </Button>
    </div>
  );
}

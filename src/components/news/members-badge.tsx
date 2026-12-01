import { Lock } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/** 会員限定 status flag shown on paywalled stories. */
export function MembersBadge({ className }: { className?: string }) {
  return (
    <Badge
      variant="outline"
      role="status"
      className={cn(
        "h-auto gap-gutter-xs rounded-sm border-transparent bg-surface-high px-gutter-sm py-gutter-xs font-label text-label-md text-premium",
        className
      )}
    >
      <Lock className="size-3.5" aria-hidden="true" />
      会員限定
    </Badge>
  );
}

/** Shown instead of 会員限定 while an article is in its unlock window (AC-37.10). */
export function FreeForNowBadge({ className }: { className?: string }) {
  return (
    <Badge
      variant="outline"
      role="status"
      className={cn(
        "h-auto gap-gutter-xs rounded-sm border-transparent bg-market-up/10 px-gutter-sm py-gutter-xs font-label text-label-md text-market-up",
        className
      )}
    >
      「期間限定で無料公開中」
    </Badge>
  );
}

/** Numbered ranking marker (1–4) used in access rankings. */
export function RankBadge({ rank }: { rank: number }) {
  return (
    <Badge className="h-6 w-6 shrink-0 justify-center rounded-sm bg-primary p-0 font-mono text-mono-md tabular-nums text-primary-foreground hover:bg-primary">
      {rank}
    </Badge>
  );
}

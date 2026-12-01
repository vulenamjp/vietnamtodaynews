import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type ArticleStatus = "draft" | "in_review" | "approved" | "scheduled" | "published" | "unpublished" | "deleted";
type RevisionStatus = "rev_draft" | "rev_in_review" | "rev_approved" | "rev_scheduled";

export const articleStatusText: Record<ArticleStatus, string> = {
  draft: "下書き",
  in_review: "審査中",
  approved: "承認済み",
  scheduled: "公開予約",
  published: "公開中",
  unpublished: "非公開",
  deleted: "削除済み",
};

export const revisionStatusText: Record<RevisionStatus, string> = {
  rev_draft: "修正版・下書き",
  rev_in_review: "修正版・審査中",
  rev_approved: "修正版・承認済み",
  rev_scheduled: "修正版・公開予約",
};

const tone: Record<ArticleStatus | RevisionStatus, string> = {
  draft: "border-border bg-surface-low text-on-surface-variant",
  in_review: "border-premium/40 bg-premium/10 text-premium",
  approved: "border-primary/30 bg-primary/5 text-primary",
  scheduled: "border-primary/30 bg-primary/5 text-primary",
  published: "border-market-up/40 bg-market-up/10 text-market-up",
  unpublished: "border-border bg-surface-high text-on-surface-variant",
  deleted: "border-destructive/40 bg-destructive/10 text-destructive",
  rev_draft: "border-dashed border-border bg-surface-low text-on-surface-variant",
  rev_in_review: "border-dashed border-premium/40 bg-premium/10 text-premium",
  rev_approved: "border-dashed border-primary/30 bg-primary/5 text-primary",
  rev_scheduled: "border-dashed border-primary/30 bg-primary/5 text-primary",
};

export function ArticleStatusBadge({ status }: { status: ArticleStatus | RevisionStatus }) {
  const text = status.startsWith("rev_") ? revisionStatusText[status as RevisionStatus] : articleStatusText[status as ArticleStatus];
  return (
    <Badge variant="outline" className={cn("rounded-sm font-label text-label-md", tone[status])}>
      {text}
    </Badge>
  );
}

/** US-74: the article came in through the editor API from an AI writing tool. Editorial screens only, never shown to readers. */
export function AiAssistedBadge() {
  return (
    <Badge variant="outline" title="AIライティングツールからAPI経由で作成・編集された記事です" className="rounded-sm border-premium/50 bg-premium/10 font-label text-label-md text-premium">
      AI支援
    </Badge>
  );
}

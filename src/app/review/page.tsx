import type { Metadata } from "next";
import Link from "next/link";

import { AiAssistedBadge } from "@/components/editor/status-badge";

import { AccessDenied, loadOrDeny } from "@/components/admin/admin-shell";
import { FilterBar, param } from "@/components/admin/filter-bar";
import { EditorShell } from "@/components/editor/editor-shell";
import { FormMessage } from "@/components/forms/form-parts";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ReviewButton } from "@/components/review/review-forms";
import { formatJst } from "@/lib/jst";
import { listPublishQueue, listReviewQueue, queueFilterOptions, type PublishQueueItem } from "@/server/articles/publishing";
import { getRequestContext, requirePageUser } from "@/server/request";

export const metadata: Metadata = { title: "審査キュー", robots: { index: false } };

const doneMessages: Record<string, string> = {
  approve: "記事を承認しました。下の「承認済み・公開待ち」から公開または公開予約ができます。",
  reject: "記事を差し戻しました。",
  approveRevision: "修正版を承認しました。下の「承認済み・公開待ち」から公開できます。",
  rejectRevision: "修正版を差し戻しました。",
  publish: "記事を公開しました。",
  publishRevision: "修正版を公開しました。公開中の記事が修正版の内容に置き換わりました。",
};

const headingClass = "font-title text-title-lg text-foreground";

const reviewHref = (item: { articleId: string; kind: "article" | "revision" }) => `/review/${item.articleId}${item.kind === "revision" ? "?target=revision" : ""}`;

function KindBadge({ kind }: { kind: "article" | "revision" }) {
  return kind === "revision" ? (
    <Badge variant="outline" className="rounded-sm border-dashed border-premium/40 text-premium">
      修正版
    </Badge>
  ) : (
    <Badge variant="outline" className="rounded-sm">
      新規記事
    </Badge>
  );
}

/** Approved, not yet live: publish now from here, or open the article to schedule it. */
function PublishQueue({ items }: { items: PublishQueueItem[] }) {
  if (items.length === 0) {
    return <p className="rounded-sm border border-border bg-card p-gutter-lg text-center font-body text-body-md text-on-surface-variant">公開待ちの記事はありません。</p>;
  }
  return (
    <div className="overflow-x-auto rounded-sm border border-border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>承認日時</TableHead>
            <TableHead>種別</TableHead>
            <TableHead>タイトル</TableHead>
            <TableHead>カテゴリ</TableHead>
            <TableHead>作成者</TableHead>
            <TableHead>公開</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => (
            <TableRow key={`${item.kind}-${item.revisionId ?? item.articleId}`}>
              <TableCell className="whitespace-nowrap font-mono text-mono-md">{item.approvedAt ? formatJst(item.approvedAt) : "—"}</TableCell>
              <TableCell>
                <KindBadge kind={item.kind} />
              </TableCell>
              <TableCell className="max-w-md whitespace-normal">
                <Link href={reviewHref(item)} className="font-label text-label-lg text-foreground hover:text-primary hover:underline">
                  {item.title}
                </Link>
                <div className="font-mono text-mono-md text-on-surface-variant">
                  /{item.slug}
                  {item.kind === "revision" ? "（公開中の記事の修正）" : ""}
                </div>
                {item.aiAssisted ? <AiAssistedBadge /> : null}
              </TableCell>
              <TableCell>{item.categoryName ?? "—"}</TableCell>
              <TableCell>{item.authorLabel}</TableCell>
              <TableCell className="whitespace-nowrap">
                {item.status === "scheduled" ? (
                  <div className="flex flex-col gap-gutter-xs">
                    <span className="font-body text-body-md">予約：{item.scheduledAt ? formatJst(item.scheduledAt) : "—"}</span>
                    <Link href={reviewHref(item)} className="font-label text-label-md text-primary hover:underline">
                      予約を変更
                    </Link>
                  </div>
                ) : (
                  <div className="flex flex-col gap-gutter-xs">
                    <ReviewButton op={item.kind === "revision" ? "publishRevision" : "publish"} articleId={item.articleId} label="今すぐ公開" size="sm" returnTo="queue" />
                    <Link href={reviewHref(item)} className="font-label text-label-md text-primary hover:underline">
                      公開予約
                    </Link>
                  </div>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** US-30: articles and revisions waiting for review, oldest submission first. */
export default async function ReviewQueuePage({ searchParams }: PageProps<"/review">) {
  const actor = await requirePageUser("/review");
  const sp = await searchParams;
  const filter = { categoryId: param(sp.categoryId), authorId: param(sp.authorId) };
  const ctx = await getRequestContext();
  const result = loadOrDeny(() => listReviewQueue(ctx, actor, filter));
  const publishQueue = result.denied ? [] : listPublishQueue(ctx, actor, filter);
  const role = actor.user.role;

  return (
    <EditorShell active="review" title="審査キュー" showAll={!result.denied} canCreate={role === "system-admin" || role === "admin" || role === "reporter"}>
      {result.denied ? (
        <AccessDenied />
      ) : (
        <>
          {doneMessages[param(sp.done) ?? ""] ? <FormMessage state={{ ok: true, message: doneMessages[param(sp.done)!] }} /> : null}
          <FilterBar
            action="/review"
            fields={(() => {
              const options = queueFilterOptions(ctx);
              return [
                { kind: "select" as const, name: "categoryId", label: "カテゴリ", value: filter.categoryId, options: options.categories.map((c) => ({ value: c.id, label: c.name })) },
                { kind: "select" as const, name: "authorId", label: "作成者", value: filter.authorId, options: options.authors.map((a) => ({ value: a.id, label: a.label })) },
              ];
            })()}
          />
          <h2 className={headingClass}>審査待ち（{result.data.length}件）</h2>
          {result.data.length === 0 ? (
            <p className="rounded-sm border border-border bg-card p-gutter-lg text-center font-body text-body-md text-on-surface-variant">審査待ちの記事はありません。</p>
          ) : (
            <div className="overflow-x-auto rounded-sm border border-border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>提出日時</TableHead>
                    <TableHead>種別</TableHead>
                    <TableHead>タイトル</TableHead>
                    <TableHead>カテゴリ</TableHead>
                    <TableHead>作成者</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {result.data.map((item) => (
                    <TableRow key={`${item.kind}-${item.revisionId ?? item.articleId}`}>
                      <TableCell className="whitespace-nowrap font-mono text-mono-md">{formatJst(item.submittedAt)}</TableCell>
                      <TableCell>
                        <KindBadge kind={item.kind} />
                      </TableCell>
                      <TableCell className="max-w-md whitespace-normal">
                        <Link href={reviewHref(item)} className="font-label text-label-lg text-foreground hover:text-primary hover:underline">
                          {item.title}
                        </Link>
                        <div className="font-mono text-mono-md text-on-surface-variant">
                          /{item.slug}
                          {item.kind === "revision" ? "（公開中の記事の修正）" : ""}
                        </div>
                        {item.aiAssisted ? <AiAssistedBadge /> : null}
                      </TableCell>
                      <TableCell>{item.categoryName ?? "—"}</TableCell>
                      <TableCell>{item.authorLabel}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <h2 id="publish-queue" className={`${headingClass} mt-gutter-md`}>
            承認済み・公開待ち（{publishQueue.length}件）
          </h2>
          <PublishQueue items={publishQueue} />
        </>
      )}
    </EditorShell>
  );
}

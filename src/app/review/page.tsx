import type { Metadata } from "next";
import Link from "next/link";

import { AiAssistedBadge } from "@/components/editor/status-badge";

import { AccessDenied, loadOrDeny } from "@/components/admin/admin-shell";
import { FilterBar, param } from "@/components/admin/filter-bar";
import { EditorShell } from "@/components/editor/editor-shell";
import { FormMessage } from "@/components/forms/form-parts";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatJst } from "@/lib/jst";
import { listReviewQueue, queueFilterOptions } from "@/server/articles/publishing";
import { getRequestContext, requirePageUser } from "@/server/request";

export const metadata: Metadata = { title: "審査キュー", robots: { index: false } };

const doneMessages: Record<string, string> = {
  approve: "記事を承認しました。公開または公開予約ができます。",
  reject: "記事を差し戻しました。",
  approveRevision: "修正版を承認しました。",
  rejectRevision: "修正版を差し戻しました。",
};

/** US-30: articles and revisions waiting for review, oldest submission first. */
export default async function ReviewQueuePage({ searchParams }: PageProps<"/review">) {
  const actor = await requirePageUser("/review");
  const sp = await searchParams;
  const filter = { categoryId: param(sp.categoryId), authorId: param(sp.authorId) };
  const ctx = await getRequestContext();
  const result = loadOrDeny(() => listReviewQueue(ctx, actor, filter));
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
                        {item.kind === "revision" ? (
                          <Badge variant="outline" className="rounded-sm border-dashed border-premium/40 text-premium">
                            修正版
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="rounded-sm">
                            新規記事
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="max-w-md whitespace-normal">
                        <Link href={`/review/${item.articleId}${item.kind === "revision" ? "?target=revision" : ""}`} className="font-label text-label-lg text-foreground hover:text-primary hover:underline">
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
        </>
      )}
    </EditorShell>
  );
}

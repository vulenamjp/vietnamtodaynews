import type { Metadata } from "next";

import { AccessDenied, AdminShell, loadOrDeny } from "@/components/admin/admin-shell";
import { param } from "@/components/admin/filter-bar";
import { ArticleActionButton } from "@/components/editor/article-action-button";
import { FormMessage } from "@/components/forms/form-parts";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { listTrash } from "@/server/articles/articles";
import { getRequestContext, requirePageUser } from "@/server/request";

export const metadata: Metadata = { title: "ゴミ箱", robots: { index: false } };

const date = new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", year: "numeric", month: "long", day: "numeric" });
const dateTime = new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", dateStyle: "medium", timeStyle: "short" });

/** Holding table for deleted articles (US-25): admins see the purge date and can restore to draft. */
export default async function TrashPage({ searchParams }: PageProps<"/admin/trash">) {
  const actor = await requirePageUser("/admin/trash");
  const sp = await searchParams;
  const ctx = await getRequestContext();
  const result = loadOrDeny(() => listTrash(ctx, actor));

  return (
    <AdminShell active="/admin/trash" title="ゴミ箱（削除済みの記事）">
      {result.denied ? (
        <AccessDenied />
      ) : (
        <>
          {param(sp.notice) === "restored" ? <FormMessage state={{ ok: true, message: "記事を下書きとして復元しました。" }} /> : null}
          <p className="font-body text-body-md text-on-surface-variant">
            削除から30日を過ぎた記事は、本文のすべての版と、他の記事で使われていない画像とともに完全に削除されます。復元すると下書きに戻ります。
          </p>
          {result.data.length === 0 ? (
            <p className="rounded-sm border border-border bg-card p-gutter-lg text-center font-body text-body-md text-on-surface-variant">ゴミ箱は空です。</p>
          ) : (
            <div className="overflow-x-auto rounded-sm border border-border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>タイトル</TableHead>
                    <TableHead>作成者</TableHead>
                    <TableHead>削除日時</TableHead>
                    <TableHead>完全削除予定日</TableHead>
                    <TableHead className="text-right">操作</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {result.data.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="max-w-md whitespace-normal">
                        <div className="font-label text-label-lg">{row.title}</div>
                        <div className="font-mono text-mono-md text-on-surface-variant">
                          /{row.slug}
                          {row.wasPublished ? "（公開済みだった記事）" : ""}
                        </div>
                      </TableCell>
                      <TableCell>{row.authorEmail}</TableCell>
                      <TableCell className="whitespace-nowrap font-mono text-mono-md">{row.deletedAt ? dateTime.format(row.deletedAt) : "—"}</TableCell>
                      <TableCell className="whitespace-nowrap">{row.purgeAfter ? date.format(row.purgeAfter) : "—"}</TableCell>
                      <TableCell className="text-right">
                        <ArticleActionButton
                          kind="restore"
                          articleId={row.id}
                          label="下書きとして復元"
                          confirm={{ title: "この記事を復元しますか？", description: "記事は下書きとして作成者の一覧に戻ります。公開するには再度審査が必要です。", confirmLabel: "復元する" }}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </>
      )}
    </AdminShell>
  );
}

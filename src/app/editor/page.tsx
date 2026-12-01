import type { Metadata } from "next";
import Link from "next/link";

import { AccessDenied, loadOrDeny, Pager } from "@/components/admin/admin-shell";
import { FilterBar, param } from "@/components/admin/filter-bar";
import { EditorShell } from "@/components/editor/editor-shell";
import { ArticleStatusBadge, articleStatusText } from "@/components/editor/status-badge";
import { FormMessage } from "@/components/forms/form-parts";
import { buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { listAllArticles, listMyArticles } from "@/server/articles/articles";
import { getRequestContext, requirePageUser } from "@/server/request";

export const metadata: Metadata = { title: "記事管理", robots: { index: false } };

const dateTime = new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", dateStyle: "short", timeStyle: "short" });
const listedStatuses = ["draft", "in_review", "approved", "scheduled", "published", "unpublished"] as const;

/** My articles (US-24), or every article for reviewers / admins. */
export default async function EditorHomePage({ searchParams }: PageProps<"/editor">) {
  const actor = await requirePageUser("/editor");
  const sp = await searchParams;
  const role = actor.user.role;
  const showAll = role === "system-admin" || role === "admin" || role === "reviewer";
  const canCreate = role === "system-admin" || role === "admin" || role === "reporter";
  const scope = showAll && param(sp.scope) === "all" ? "all" : "mine";
  const params = { scope: scope === "all" ? "all" : undefined, status: param(sp.status), q: param(sp.q) };
  const page = Number(param(sp.page) ?? 1) || 1;
  const ctx = await getRequestContext();
  const result = loadOrDeny(() => (scope === "all" ? listAllArticles : listMyArticles)(ctx, actor, { ...params, page }));

  return (
    <EditorShell
      active={scope}
      title={scope === "all" ? "すべての記事" : "自分の記事"}
      showAll={showAll}
      canCreate={canCreate}
      actions={
        canCreate ? (
          <Link href="/editor/articles/new" className={buttonVariants()}>
            記事を作成
          </Link>
        ) : null
      }
    >
      {result.denied ? (
        <AccessDenied />
      ) : (
        <>
          {param(sp.notice) === "deleted" ? <FormMessage state={{ ok: true, message: "記事を削除しました（30日間は管理者が復元できます）。" }} /> : null}
          <FilterBar
            action="/editor"
            hidden={{ scope: params.scope }}
            fields={[
              { kind: "select", name: "status", label: "状態", value: params.status, options: listedStatuses.map((s) => ({ value: s, label: articleStatusText[s] })) },
              { kind: "text", name: "q", label: "タイトル・スラッグ", value: params.q },
            ]}
          />
          {result.data.rows.length === 0 ? (
            <p className="rounded-sm border border-border bg-card p-gutter-lg text-center font-body text-body-md text-on-surface-variant">
              記事はまだありません。
            </p>
          ) : (
            <div className="overflow-x-auto rounded-sm border border-border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>タイトル</TableHead>
                    <TableHead>状態</TableHead>
                    <TableHead>カテゴリ</TableHead>
                    {scope === "all" ? <TableHead>作成者</TableHead> : null}
                    <TableHead>更新日時</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {result.data.rows.map((row) => {
                    const reason = row.revisionRejectionReason ?? row.lastRejectionReason;
                    return (
                      <TableRow key={row.id}>
                        <TableCell className="max-w-md whitespace-normal">
                          <Link href={`/editor/articles/${row.id}`} className="font-label text-label-lg text-foreground hover:text-primary hover:underline">
                            {row.title}
                          </Link>
                          <div className="font-mono text-mono-md text-on-surface-variant">/{row.slug}</div>
                          {reason ? (
                            <p className="mt-gutter-xs rounded-sm border border-destructive/30 bg-destructive/5 px-gutter-xs py-0.5 font-body text-label-md text-destructive">
                              差し戻し理由：{reason}
                            </p>
                          ) : null}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col items-start gap-gutter-xs">
                            <ArticleStatusBadge status={row.status} />
                            {row.revisionStatus ? <ArticleStatusBadge status={row.revisionStatus} /> : null}
                          </div>
                        </TableCell>
                        <TableCell>{row.categoryName ?? "—"}</TableCell>
                        {scope === "all" ? <TableCell>{row.authorLabel}</TableCell> : null}
                        <TableCell className="whitespace-nowrap font-mono text-mono-md">{row.updatedAt ? dateTime.format(row.updatedAt) : "—"}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
          <Pager path="/editor" params={params} page={result.data.page} pageSize={result.data.pageSize} total={result.data.total} />
        </>
      )}
    </EditorShell>
  );
}

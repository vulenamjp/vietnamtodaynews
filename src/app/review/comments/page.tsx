import type { Metadata } from "next";
import Link from "next/link";

import { AccessDenied, loadOrDeny } from "@/components/admin/admin-shell";
import { CloseCommentsForm, ModerateCommentForm } from "@/components/comments/comment-forms";
import { EditorShell } from "@/components/editor/editor-shell";
import { Badge } from "@/components/ui/badge";
import { formatJst } from "@/lib/jst";
import { articleHref } from "@/lib/routes";
import { listModerationQueue } from "@/server/comments/comments";
import { getRequestContext, requirePageUser } from "@/server/request";

export const metadata: Metadata = { title: "コメント管理", robots: { index: false } };

/** US-66: reported and hidden comments, oldest report first (AC-66.01). */
export default async function CommentModerationPage() {
  const actor = await requirePageUser("/review/comments");
  const ctx = await getRequestContext();
  const result = loadOrDeny(() => listModerationQueue(ctx, actor));
  const role = actor.user.role;

  return (
    <EditorShell active="comments" title="コメント管理" showAll={!result.denied} canCreate={role === "system-admin" || role === "admin" || role === "reporter"}>
      {result.denied ? (
        <AccessDenied />
      ) : result.data.length === 0 ? (
        <p className="rounded-sm border border-border bg-card p-gutter-lg text-center font-body text-body-md text-on-surface-variant">通報されたコメント・非表示のコメントはありません。</p>
      ) : (
        <ol className="flex flex-col gap-gutter-md">
          {result.data.map((item) => (
            <li key={item.id} className="flex flex-col gap-gutter-sm rounded-sm border border-border bg-card p-gutter-md">
              <div className="flex flex-wrap items-center gap-gutter-xs font-label text-label-md text-on-surface-variant">
                {item.hiddenAt ? <Badge variant="secondary">非表示</Badge> : <Badge variant="destructive">通報 {item.reportCount}件</Badge>}
                <span>
                  記事：
                  {item.article.status === "published" ? (
                    <Link href={`${articleHref(item.article.slug)}#comments`} className="text-primary hover:underline">
                      {item.article.title}
                    </Link>
                  ) : (
                    `${item.article.title}（非公開）`
                  )}
                </span>
                {item.article.commentsClosed ? <Badge variant="outline">受付終了</Badge> : null}
              </div>
              <div className="flex flex-wrap items-center gap-gutter-xs font-label text-label-md text-on-surface-variant">
                <span className="text-foreground">{item.authorName}</span>
                <span>{item.authorEmail}</span>
                <time dateTime={item.createdAt.toISOString()}>{formatJst(item.createdAt)}</time>
              </div>
              <p className="whitespace-pre-wrap break-words rounded-sm bg-surface-low p-gutter-sm font-body text-body-md text-foreground">{item.body}</p>
              {item.reports.length ? (
                <ul className="flex flex-col gap-1 font-body text-label-md text-on-surface-variant">
                  {item.reports.map((r, i) => (
                    <li key={i}>
                      {formatJst(r.createdAt)} 通報：{r.reason}
                    </li>
                  ))}
                </ul>
              ) : null}
              {item.hiddenReason ? <p className="font-body text-label-md text-on-surface-variant">非表示の理由：{item.hiddenReason}</p> : null}
              <div className="grid gap-gutter-md lg:grid-cols-2">
                <ModerateCommentForm commentId={item.id} hidden={Boolean(item.hiddenAt)} />
                <CloseCommentsForm articleId={item.article.id} closed={item.article.commentsClosed} />
              </div>
            </li>
          ))}
        </ol>
      )}
    </EditorShell>
  );
}

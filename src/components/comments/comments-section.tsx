import Link from "next/link";
import { MessageSquare } from "lucide-react";

import { CloseCommentsForm, DeleteOwnCommentButton, ModerateCommentForm, PostCommentForm, ReportCommentForm } from "@/components/comments/comment-forms";
import { Badge } from "@/components/ui/badge";
import { formatJst } from "@/lib/jst";
import type { CommentsSection as Section } from "@/server/comments/comments";

/**
 * Comment block under an article (US-65). Readers without full rights get
 * the count only (ASM-09). Bodies render as plain text (AC-65.04).
 */
export function CommentsSection({ section, maxChars, loginHref }: { section: Section; maxChars: number; loginHref: string }) {
  return (
    <section id="comments" aria-labelledby="comments-title" className="mt-gutter-lg flex flex-col gap-gutter-md border-t border-border pt-gutter-lg">
      <h2 id="comments-title" className="flex items-center gap-gutter-xs font-title text-title-lg text-foreground">
        <MessageSquare className="size-5" aria-hidden="true" />
        コメント（{section.count}件）
      </h2>

      {!section.visible ? (
        <p className="rounded-sm border border-border bg-surface-low p-gutter-md font-body text-body-md text-on-surface-variant">
          コメントは、この記事を全文でお読みいただける方に表示されます。
        </p>
      ) : (
        <>
          {section.comments.length === 0 ? <p className="font-body text-body-md text-on-surface-variant">まだコメントはありません。</p> : null}
          <ol className="flex flex-col divide-y divide-border">
            {section.comments.map((c) => (
              <li key={c.id} className="flex flex-col gap-gutter-xs py-gutter-sm">
                <div className="flex flex-wrap items-center gap-gutter-xs font-label text-label-md text-on-surface-variant">
                  <span className="text-foreground">{c.authorName}</span>
                  <time dateTime={c.createdAt.toISOString()}>{formatJst(c.createdAt)}</time>
                  {c.hidden ? <Badge variant="secondary">非表示：{c.hiddenReason}</Badge> : null}
                  {section.isModerator && c.reportCount > 0 ? <Badge variant="destructive">通報 {c.reportCount}件</Badge> : null}
                </div>
                <p className="comment-body whitespace-pre-wrap break-words font-body text-body-md text-foreground">{c.body}</p>
                <div className="flex flex-wrap items-center gap-gutter-sm">
                  {c.mine ? <DeleteOwnCommentButton commentId={c.id} /> : section.isModerator ? null : <ReportCommentForm commentId={c.id} reported={c.reportedByMe} />}
                </div>
                {section.isModerator ? (
                  <details className="rounded-sm border border-border p-gutter-sm">
                    <summary className="cursor-pointer font-label text-label-md text-primary">モデレーション</summary>
                    <div className="mt-gutter-sm">
                      <ModerateCommentForm commentId={c.id} hidden={c.hidden} />
                    </div>
                  </details>
                ) : null}
              </li>
            ))}
          </ol>
        </>
      )}

      {section.canPost ? (
        <PostCommentForm articleId={section.articleId} maxChars={maxChars} />
      ) : section.postBlockedReason === "closed" ? (
        <p className="font-body text-body-md text-on-surface-variant">この記事のコメント受付は終了しました。</p>
      ) : section.postBlockedReason === "anonymous" ? (
        <p className="font-body text-body-md text-on-surface-variant">
          {section.freeForMembers ? "コメントの投稿は会員（登録無料）の方がご利用いただけます。" : "コメントの投稿は電子版をご契約中の会員の方のみご利用いただけます。"}
          <Link href={loginHref} className="ml-1 font-label text-label-lg text-primary underline underline-offset-4">
            ログイン
          </Link>
          {section.freeForMembers ? (
            <Link href="/register" className="ml-1 font-label text-label-lg text-primary underline underline-offset-4">
              無料会員登録
            </Link>
          ) : null}
        </p>
      ) : section.postBlockedReason === "unverified" ? (
        <p className="font-body text-body-md text-on-surface-variant">
          コメントを投稿するには、メールアドレスの確認を完了してください。
          <Link href="/account" className="ml-1 font-label text-label-lg text-primary underline underline-offset-4">
            確認メールを再送する
          </Link>
        </p>
      ) : (
        <p className="font-body text-body-md text-on-surface-variant">
          コメントの投稿は電子版をご契約中の会員の方のみご利用いただけます。
          <Link href="/subscribe" className="ml-1 font-label text-label-lg text-primary underline underline-offset-4">
            プランを見る
          </Link>
        </p>
      )}

      {section.isModerator ? (
        <div className="rounded-sm border border-border bg-surface-low p-gutter-sm">
          <CloseCommentsForm articleId={section.articleId} closed={section.closed} />
        </div>
      ) : null}
    </section>
  );
}

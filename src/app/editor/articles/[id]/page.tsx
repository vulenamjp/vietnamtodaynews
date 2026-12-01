import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ArticleActionButton } from "@/components/editor/article-action-button";
import { ArticleForm, type ArticleFormValues } from "@/components/editor/article-form";
import { EditorShell } from "@/components/editor/editor-shell";
import { AiAssistedBadge, ArticleStatusBadge } from "@/components/editor/status-badge";
import { param } from "@/components/admin/filter-bar";
import { FormMessage } from "@/components/forms/form-parts";
import { getArticleForEditor, listCategories } from "@/server/articles/articles";
import { topicChoicesByCategory } from "@/server/categories/topics";
import { sanitizeArticleHtml } from "@/server/content/sanitize";
import type { Article, ArticleRevision } from "@/server/db/schema";
import { isAppError } from "@/server/errors";
import { getRequestContext, requirePageUser } from "@/server/request";

export const metadata: Metadata = { title: "記事の編集", robots: { index: false } };

const dateTime = new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", dateStyle: "medium", timeStyle: "short" });

const notices: Record<string, string> = {
  created: "下書きを作成しました。",
  saved: "下書きを保存しました。",
  submitted: "審査に提出しました。",
  withdrawn: "下書きに戻しました。編集後、もう一度審査に提出してください。",
  "revision-created": "修正版を作成しました。公開中の記事は修正版が公開されるまでそのまま表示されます。",
  "revision-cancelled": "修正版を取り消しました。",
  "revision-submitted": "修正版を審査に提出しました。",
};

function formValues(source: Pick<Article, "title" | "categoryId" | "topic" | "sapo" | "coverImageUrl" | "coverImageAlt" | "coverImageCaption" | "keywords" | "readingTimeMinutes">, slug: string, body: string): ArticleFormValues {
  return {
    title: source.title,
    slug,
    categoryId: source.categoryId ?? "",
    topic: source.topic ?? "",
    sapo: source.sapo ?? "",
    coverImageUrl: source.coverImageUrl ?? "",
    coverImageAlt: source.coverImageAlt ?? "",
    coverImageCaption: source.coverImageCaption ?? "",
    keywords: source.keywords.join(", "),
    readingTimeMinutes: source.readingTimeMinutes ? String(source.readingTimeMinutes) : "",
    body,
  };
}

export default async function EditArticlePage({ params, searchParams }: PageProps<"/editor/articles/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const actor = await requirePageUser(`/editor/articles/${id}`);
  const ctx = await getRequestContext();

  let data;
  try {
    data = await getArticleForEditor(ctx, actor, id);
  } catch (error) {
    // Unknown and not-allowed look the same (AC-20.11).
    if (isAppError(error) && error.code === "not_found") notFound();
    throw error;
  }
  const { article, body, revision, revisionBody, owner, actions } = data;
  const role = actor.user.role;
  const categories = listCategories(ctx, { includeId: revision?.categoryId ?? article.categoryId });
  const topicChoices = topicChoicesByCategory(ctx.db);
  const categoryName = categories.find((c) => c.id === article.categoryId)?.name ?? "—";
  const notice = notices[param(sp.notice) ?? ""];

  return (
    <EditorShell
      active={null}
      title={article.title || "（無題）"}
      showAll={role === "system-admin" || role === "admin" || role === "reviewer"}
      canCreate={role === "system-admin" || role === "admin" || role === "reporter"}
      actions={
        <div className="flex gap-gutter-md">
          {role === "system-admin" || role === "admin" || role === "reviewer" ? (
            <Link href={`/review/${article.id}`} className="font-label text-label-lg text-primary hover:underline">
              審査・公開の管理
            </Link>
          ) : null}
          <Link href="/editor" className="font-label text-label-lg text-primary hover:underline">
            一覧へ戻る
          </Link>
        </div>
      }
    >
      {notice ? <FormMessage state={{ ok: true, message: notice }} /> : null}

      <section aria-label="記事の状態" className="flex flex-col gap-gutter-sm rounded-sm border border-border bg-card p-gutter-md">
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <ArticleStatusBadge status={article.status} />
          {revision ? <ArticleStatusBadge status={revision.status} /> : null}
          {article.aiAssisted ? <AiAssistedBadge /> : null}
          <span className="font-mono text-mono-md text-on-surface-variant">/articles/{article.slug}</span>
        </div>
        <p className="font-body text-body-md text-on-surface-variant">
          作成者：{owner.label}
          {owner.isSelf ? "（自分）" : ""} ・ 最終更新：{article.updatedAt ? dateTime.format(article.updatedAt) : "—"}
        </p>
        {article.lastRejectionReason || revision?.lastRejectionReason ? (
          <p className="rounded-sm border border-destructive/30 bg-destructive/5 px-gutter-sm py-gutter-xs font-body text-body-md text-destructive">
            差し戻し理由：{revision?.lastRejectionReason ?? article.lastRejectionReason}
          </p>
        ) : null}

        {actions.author ? (
          <div className="flex flex-wrap items-start gap-gutter-sm border-t border-border pt-gutter-sm">
            {actions.withdraw ? (
              <ArticleActionButton
                kind="withdraw"
                articleId={article.id}
                label="下書きに戻す"
                confirm={{
                  title: "下書きに戻しますか？",
                  description:
                    article.status === "scheduled"
                      ? "公開予約は取り消されます。編集後は最初から審査を受け直す必要があります。"
                      : "編集後は最初から審査を受け直す必要があります。",
                  confirmLabel: "下書きに戻す",
                }}
              />
            ) : null}
            {actions.createRevision ? <ArticleActionButton kind="createRevision" articleId={article.id} label="修正版を作成して編集" variant="default" /> : null}
            {actions.submitRevision ? <ArticleActionButton kind="submitRevision" articleId={article.id} label="修正版を審査に提出" variant="default" /> : null}
            {actions.cancelRevision ? (
              <ArticleActionButton
                kind="cancelRevision"
                articleId={article.id}
                label="修正版を取り消す"
                confirm={{ title: "修正版を取り消しますか？", description: "修正版の変更内容は破棄されます。公開中の記事は変わりません。", confirmLabel: "取り消す" }}
              />
            ) : null}
            <div className="ml-auto">
              <ArticleActionButton
                kind="delete"
                articleId={article.id}
                label="記事を削除"
                variant="destructive"
                disabledReason={actions.delete ? null : actions.deleteBlockedReason}
                confirm={{
                  title: "この記事を削除しますか？",
                  description:
                    article.status === "published"
                      ? "公開中の記事は非公開にしてから一時保管テーブルへ移動します。30日以内なら管理者が復元できます。"
                      : "記事は一時保管テーブルへ移動します。30日以内なら管理者が復元できます。",
                  confirmLabel: "削除する",
                }}
              />
            </div>
          </div>
        ) : null}
      </section>

      {actions.edit ? (
        <ArticleForm
          articleId={article.id}
          initial={formValues(article, article.slugBase ?? "", body)}
          categories={categories}
          topicChoices={topicChoices}
          slugLocked={article.slugLocked}
          fullSlug={article.slug}
          publicId={article.publicId}
          canSubmit={actions.submit}
        />
      ) : revision && actions.editRevision ? (
        <>
          <p className="font-body text-body-md text-on-surface-variant">修正版を編集しています。公開中の記事は、修正版が審査・公開されるまで変更されません。</p>
          <ArticleForm
            articleId={article.id}
            target="revision"
            initial={formValues(revision, article.slugBase ?? "", revisionBody ?? "")}
            categories={categories}
            topicChoices={topicChoices}
            fullSlug={article.slug}
            publicId={article.publicId}
            slugLocked
            canSubmit={actions.submitRevision}
          />
        </>
      ) : (
        <ReadOnlyArticle article={revision ?? article} slug={article.slug} body={revision ? (revisionBody ?? "") : body} categoryName={categoryName} label={revision ? "修正版（閲覧のみ）" : "記事内容（閲覧のみ）"} />
      )}
    </EditorShell>
  );
}

function ReadOnlyArticle({
  article,
  slug,
  body,
  categoryName,
  label,
}: {
  article: Article | ArticleRevision;
  slug: string;
  body: string;
  categoryName: string;
  label: string;
}) {
  return (
    <article aria-label={label} className="flex flex-col gap-gutter-md rounded-sm border border-border bg-card p-gutter-lg">
      <p className="font-label text-label-md text-on-surface-variant">
        {label} ・ {categoryName} ・ /articles/{slug}
      </p>
      {article.coverImageUrl ? (
        <figure className="flex flex-col gap-gutter-xs">
          {/* eslint-disable-next-line @next/next/no-img-element -- uploaded media, arbitrary size */}
          <img src={article.coverImageUrl} alt={article.coverImageAlt ?? ""} className="max-h-96 w-full rounded-sm object-cover" />
          {article.coverImageCaption ? <figcaption className="font-body text-label-md text-on-surface-variant">{article.coverImageCaption}</figcaption> : null}
        </figure>
      ) : null}
      {article.sapo ? <p className="font-body text-body-lg text-on-surface-variant">{article.sapo}</p> : null}
      {/* Stored HTML is sanitized on save; it is sanitized again here before rendering (US-51). */}
      <div className="article-prose font-body text-body-lg" dangerouslySetInnerHTML={{ __html: sanitizeArticleHtml(body) }} />
    </article>
  );
}

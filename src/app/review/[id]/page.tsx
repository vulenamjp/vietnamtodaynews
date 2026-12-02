import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ArticleReaderView, type ReaderArticle } from "@/components/article/article-reader-view";
import { AccessDenied } from "@/components/admin/admin-shell";
import { param } from "@/components/admin/filter-bar";
import { EditorShell } from "@/components/editor/editor-shell";
import { AiAssistedBadge, ArticleStatusBadge } from "@/components/editor/status-badge";
import { FormMessage } from "@/components/forms/form-parts";
import { ReasonForm, ReviewButton, ScheduleForm, UnlockForm } from "@/components/review/review-forms";
import { cn } from "@/lib/utils";
import { formatJst, toJstInputValue } from "@/lib/jst";
import { getReviewView } from "@/server/articles/publishing";
import { sanitizeArticleHtml } from "@/server/content/sanitize";
import { isAppError } from "@/server/errors";
import { freeForMembers } from "@/server/reading/reading";
import { getRequestContext, requirePageUser } from "@/server/request";

export const metadata: Metadata = { title: "審査・公開", robots: { index: false } };

const doneMessages: Record<string, string> = {
  publish: "記事を公開しました。",
  publishRevision: "修正版を公開しました。公開中の記事が修正版の内容に置き換わりました。",
  unpublish: "記事を非公開にしました。URLは404になります。",
  schedule: "公開予約を設定しました。",
  cancelSchedule: "公開予約を取り消しました（承認済みに戻りました）。",
  scheduleRevision: "修正版の公開予約を設定しました。",
  cancelRevisionSchedule: "修正版の公開予約を取り消しました。",
  setUnlock: "無料公開期間を設定しました。",
  updateUnlock: "無料公開期間を変更しました。",
  cancelUnlock: "無料公開を取り消しました。記事はすぐに会員限定に戻ります。",
};

type Search = Record<string, string | string[] | undefined>;

function Toggle({ id, sp, name, value, label }: { id: string; sp: Search; name: string; value: string; label: string }) {
  const params = new URLSearchParams();
  for (const key of ["target", "view", "device"]) {
    const v = param(sp[key]);
    if (v) params.set(key, v);
  }
  if (value) params.set(name, value);
  else params.delete(name);
  const active = (param(sp[name]) ?? "") === value;
  return (
    <Link
      href={`/review/${id}?${params.toString()}`}
      aria-current={active ? "true" : undefined}
      className={cn(
        "rounded-sm px-gutter-sm py-gutter-xs font-label text-label-md",
        active ? "bg-primary text-primary-foreground" : "border border-border bg-surface-lowest text-on-surface-variant hover:text-foreground"
      )}
    >
      {label}
    </Link>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-gutter-sm rounded-sm border border-border bg-card p-gutter-md">
      <h2 className="font-title text-title-md text-foreground">{title}</h2>
      {children}
    </section>
  );
}

/** US-31 preview + US-32/33/34/36/37 controls for one article. */
export default async function ReviewArticlePage({ params, searchParams }: PageProps<"/review/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const actor = await requirePageUser(`/review/${id}`);
  const ctx = await getRequestContext();

  let view;
  try {
    view = await getReviewView(ctx, actor, id);
  } catch (error) {
    if (isAppError(error) && error.code === "not_found") notFound();
    if (isAppError(error) && (error.code === "forbidden" || error.code === "unauthenticated")) {
      return (
        <EditorShell active={null} title="審査・公開" showAll={false} canCreate={false}>
          <AccessDenied />
        </EditorShell>
      );
    }
    throw error;
  }

  const { article, body, revision, revisionBody, unlockWindow, unlockedNow } = view;
  const target = param(sp.target) === "revision" && revision ? "revision" : "article";
  const anonymousView = param(sp.view) === "anonymous";
  const mobile = param(sp.device) === "mobile";
  const source = target === "revision" && revision ? revision : article;
  const sourceBody = target === "revision" ? (revisionBody ?? "") : body;

  // What a reader would get: the full body, or only the preview (the rest is never rendered).
  const fullHtml = sanitizeArticleHtml(sourceBody);
  const showFull = !anonymousView || (target === "article" && unlockedNow);
  const preview = showFull ? null : view.preview(sourceBody);
  const reader: ReaderArticle = {
    categoryName: view.categoryName,
    title: source.title,
    publishedLabel: article.originalPublishedAt ? formatJst(article.originalPublishedAt) : article.scheduledAt ? `${formatJst(article.scheduledAt)}（予約）` : "未公開",
    updatedLabel: target === "revision" ? formatJst(ctx.now) : null,
    readingMinutes: source.readingTimeMinutes,
    sapo: source.sapo,
    cover: source.coverImageUrl ? { url: source.coverImageUrl, alt: source.coverImageAlt ?? "", caption: source.coverImageCaption } : null,
    authorLabel: view.authorLabel,
    html: preview ? preview.html : fullHtml,
    badge: target === "article" && unlockedNow ? "unlocked" : "members",
    paywalled: Boolean(preview?.truncated),
    cta: freeForMembers(ctx.config) ? "register" : "signup",
  };

  const notice = doneMessages[param(sp.done) ?? ""];
  const windowState = !unlockWindow
    ? null
    : article.status !== "published"
      ? "記事が公開されていないため、現在は無効です。"
      : unlockedNow
        ? "適用中：だれでも全文を読めます。"
        : unlockWindow.startsAt > ctx.now
          ? "開始前です。"
          : "終了しました。";

  return (
    <EditorShell
      active={null}
      title={article.title || "（無題）"}
      showAll
      canCreate={actor.user.role !== "reviewer"}
      actions={
        <div className="flex gap-gutter-md">
          <Link href={`/editor/articles/${article.id}`} className="font-label text-label-lg text-primary hover:underline">
            編集画面
          </Link>
          <Link href="/review" className="font-label text-label-lg text-primary hover:underline">
            審査キューへ
          </Link>
        </div>
      }
    >
      {notice ? <FormMessage state={{ ok: true, message: notice }} /> : null}

      <div className="flex flex-wrap items-center gap-gutter-sm">
        <ArticleStatusBadge status={article.status} />
        {revision ? <ArticleStatusBadge status={revision.status} /> : null}
        {article.aiAssisted ? <AiAssistedBadge /> : null}
        <span className="font-mono text-mono-md text-on-surface-variant">/articles/{article.slug}</span>
      </div>

      <div className="grid gap-gutter-lg lg:grid-cols-12">
        <div className="flex min-w-0 flex-col gap-gutter-md lg:col-span-8">
          <div className="flex flex-wrap items-center gap-gutter-xs" role="group" aria-label="プレビューの切り替え">
            {revision ? (
              <>
                <Toggle id={id} sp={sp} name="target" value="" label="公開版・元記事" />
                <Toggle id={id} sp={sp} name="target" value="revision" label="修正版" />
                <span className="mx-gutter-xs h-5 border-l border-border" aria-hidden="true" />
              </>
            ) : null}
            <Toggle id={id} sp={sp} name="view" value="" label="全文（会員表示）" />
            <Toggle id={id} sp={sp} name="view" value="anonymous" label="非会員の表示" />
            <span className="mx-gutter-xs h-5 border-l border-border" aria-hidden="true" />
            <Toggle id={id} sp={sp} name="device" value="" label="PC" />
            <Toggle id={id} sp={sp} name="device" value="mobile" label="スマホ幅" />
          </div>
          {anonymousView && preview ? (
            <p className="font-label text-label-md text-on-surface-variant">
              非会員には本文 {preview.totalChars} 文字のうち先頭 {preview.previewChars} 文字（上限 {preview.limit} 文字）のみ表示されます。
            </p>
          ) : null}

          <div className={cn(mobile && "mx-auto w-full max-w-[390px] rounded-sm border-8 border-surface-highest")}>
            <ArticleReaderView article={reader} />
          </div>

          {target === "revision" && view.diff ? (
            <Section title="公開中の版との差分">
              {revision && revision.title !== article.title ? (
                <p className="font-body text-body-md">
                  <span className="font-label text-label-md text-on-surface-variant">タイトル：</span>
                  <del className="bg-destructive/10 text-destructive">{article.title}</del> → <ins className="bg-market-up/10 text-market-up no-underline">{revision.title}</ins>
                </p>
              ) : null}
              <ol className="flex flex-col gap-gutter-xs font-body text-body-md">
                {view.diff.map((line, index) => (
                  <li
                    key={index}
                    className={cn(
                      "rounded-sm px-gutter-sm py-gutter-xs",
                      line.type === "added" && "border-l-4 border-market-up bg-market-up/10",
                      line.type === "removed" && "border-l-4 border-destructive bg-destructive/10 line-through",
                      line.type === "same" && "text-on-surface-variant"
                    )}
                  >
                    <span className="sr-only">{line.type === "added" ? "追加：" : line.type === "removed" ? "削除：" : "変更なし："}</span>
                    {line.text}
                  </li>
                ))}
              </ol>
            </Section>
          ) : null}
        </div>

        <aside className="flex flex-col gap-gutter-md lg:col-span-4" aria-label="審査・公開の操作">
          <Section title="記事">
            {article.status === "in_review" ? (
              <>
                <ReviewButton op="approve" articleId={article.id} label="承認する" />
                <ReasonForm op="reject" articleId={article.id} label="差し戻す" placeholder="例：Ảnh đại diện thiếu nguồn" />
              </>
            ) : null}
            {article.status === "approved" ? (
              <>
                <ReviewButton op="publish" articleId={article.id} label="今すぐ公開" />
                <ScheduleForm op="schedule" articleId={article.id} label="公開予約" defaultValue={toJstInputValue(new Date(ctx.now.getTime() + 60 * 60 * 1000))} />
              </>
            ) : null}
            {article.status === "scheduled" ? (
              <>
                <p className="font-body text-body-md">公開予定：{formatJst(article.scheduledAt)}（日本時間）</p>
                <ScheduleForm op="schedule" articleId={article.id} label="予約日時を変更" defaultValue={toJstInputValue(article.scheduledAt)} />
                <ReviewButton op="cancelSchedule" articleId={article.id} label="公開予約を取り消す" variant="outline" />
              </>
            ) : null}
            {article.status === "published" ? (
              <>
                <p className="font-body text-body-md">
                  初回公開：{formatJst(article.originalPublishedAt)}
                  <br />
                  最終公開：{formatJst(article.publishedAt)}
                </p>
                <ReasonForm op="unpublish" articleId={article.id} label="非公開にする" placeholder="例：Thông tin sai lệch cần đính chính" />
              </>
            ) : null}
            {article.status === "unpublished" ? (
              <>
                {article.lastUnpublishReason ? <p className="font-body text-body-md text-on-surface-variant">非公開の理由：{article.lastUnpublishReason}</p> : null}
                <ReviewButton op="publish" articleId={article.id} label="再公開する" />
              </>
            ) : null}
            {article.status === "draft" ? <p className="font-body text-body-md text-on-surface-variant">下書きのため、審査・公開の操作はありません。</p> : null}
          </Section>

          {revision ? (
            <Section title="修正版">
              {revision.status === "rev_in_review" ? (
                <>
                  <ReviewButton op="approveRevision" articleId={article.id} label="修正版を承認" />
                  <ReasonForm op="rejectRevision" articleId={article.id} label="修正版を差し戻す" placeholder="差し戻しの理由" />
                </>
              ) : null}
              {revision.status === "rev_approved" ? (
                <>
                  {article.status === "published" ? (
                    <ReviewButton op="publishRevision" articleId={article.id} label="修正版を今すぐ公開" />
                  ) : (
                    <p className="font-body text-body-md text-on-surface-variant">記事が公開中でないため、修正版はまだ公開できません。</p>
                  )}
                  <ScheduleForm op="scheduleRevision" articleId={article.id} label="修正版の公開予約" defaultValue={toJstInputValue(new Date(ctx.now.getTime() + 60 * 60 * 1000))} />
                </>
              ) : null}
              {revision.status === "rev_scheduled" ? (
                <>
                  <p className="font-body text-body-md">公開予定：{formatJst(revision.scheduledAt)}（日本時間）</p>
                  <ScheduleForm op="scheduleRevision" articleId={article.id} label="予約日時を変更" defaultValue={toJstInputValue(revision.scheduledAt)} />
                  <ReviewButton op="cancelRevisionSchedule" articleId={article.id} label="予約を取り消す" variant="outline" />
                </>
              ) : null}
              {revision.status === "rev_draft" ? <p className="font-body text-body-md text-on-surface-variant">修正版は作成者が編集中です。</p> : null}
            </Section>
          ) : null}

          {article.status === "published" || article.status === "scheduled" || unlockWindow ? (
            <Section title="期間限定の無料公開">
              <p className="font-body text-label-md text-on-surface-variant">この記事だけが対象です（サイト全体の無料公開はできません）。終了日時は必須です。</p>
              {unlockWindow ? (
                <>
                  <p className="font-body text-body-md">
                    {formatJst(unlockWindow.startsAt)} 〜 {formatJst(unlockWindow.endsAt)}
                    <br />
                    <span className="text-on-surface-variant">{windowState}</span>
                  </p>
                  <UnlockForm articleId={article.id} mode="update" defaultStart={toJstInputValue(unlockWindow.startsAt)} defaultEnd={toJstInputValue(unlockWindow.endsAt)} />
                  <ReviewButton op="cancelUnlock" articleId={article.id} label="無料公開を取り消す" variant="outline" />
                </>
              ) : (
                <UnlockForm
                  articleId={article.id}
                  mode="set"
                  defaultStart={toJstInputValue(article.status === "scheduled" ? article.scheduledAt : article.publishedAt)}
                  defaultEnd=""
                />
              )}
            </Section>
          ) : null}
        </aside>
      </div>
    </EditorShell>
  );
}

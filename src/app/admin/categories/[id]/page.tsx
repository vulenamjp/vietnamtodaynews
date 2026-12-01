import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AccessDenied, AdminShell, loadOrDeny } from "@/components/admin/admin-shell";
import { CreateTopicForm, DeleteTopicButton, HideTopicButton, MergeTopicForm, RenameTopicForm, TopicOrderButtons } from "@/components/admin/topic-forms";
import { Badge } from "@/components/ui/badge";
import { listTopicsForAdmin } from "@/server/categories/topics";
import { isAppError } from "@/server/errors";
import { getRequestContext, requirePageUser } from "@/server/request";

export const metadata: Metadata = { title: "サブトピック管理", robots: { index: false } };

/** US-61: the managed sub-topics of one category. */
export default async function CategoryTopicsPage({ params }: PageProps<"/admin/categories/[id]">) {
  const { id } = await params;
  const actor = await requirePageUser(`/admin/categories/${id}`);
  const ctx = await getRequestContext();
  let result;
  try {
    result = loadOrDeny(() => listTopicsForAdmin(ctx, actor, id));
  } catch (error) {
    if (isAppError(error) && error.code === "not_found") notFound();
    throw error;
  }

  return (
    <AdminShell active="/admin/categories" title={result.denied ? "サブトピック管理" : `サブトピック：${result.data.category.name}`}>
      {result.denied ? (
        <AccessDenied />
      ) : (
        <>
          <Link href="/admin/categories" className="self-start font-label text-label-md text-primary hover:underline">
            ← カテゴリ一覧へ
          </Link>
          <p className="font-body text-body-md text-on-surface-variant">
            記者は記事のサブトピックをこの一覧から選びます（自由入力はできません）。名前の変更・統合は、このカテゴリのすべての記事（下書き・修正版を含む）に反映されます。
          </p>
          <section aria-labelledby="new-topic" className="flex flex-col gap-gutter-sm rounded-sm border border-border bg-card p-gutter-lg">
            <h2 id="new-topic" className="font-title text-title-lg text-foreground">
              サブトピックを追加
            </h2>
            <CreateTopicForm categoryId={result.data.category.id} />
          </section>

          {result.data.topics.length === 0 ? (
            <p className="rounded-sm border border-border bg-card p-gutter-lg text-center font-body text-body-md text-on-surface-variant">このカテゴリにはサブトピックがありません。</p>
          ) : (
            <ol className="flex flex-col gap-gutter-sm" aria-label="サブトピック一覧">
              {result.data.topics.map((topic, index, all) => (
                <li key={topic.id} className="flex flex-col gap-gutter-sm rounded-sm border border-border bg-card p-gutter-md lg:flex-row lg:items-start">
                  <div className="flex shrink-0 items-center gap-gutter-sm lg:w-36 lg:flex-col lg:items-start">
                    <span className="font-mono text-mono-md text-on-surface-variant">#{index + 1}</span>
                    <TopicOrderButtons id={topic.id} name={topic.name} isFirst={index === 0} isLast={index === all.length - 1} />
                    {topic.hidden ? <Badge variant="secondary">非表示</Badge> : null}
                  </div>
                  <div className="min-w-0 flex-1">
                    <RenameTopicForm id={topic.id} name={topic.name} />
                  </div>
                  <div className="flex shrink-0 flex-col gap-gutter-xs lg:w-60">
                    <p className="font-body text-label-md text-on-surface-variant">
                      記事 {topic.articleCount}件（公開中 {topic.publishedCount}件）{topic.revisionCount ? `・修正版 ${topic.revisionCount}件` : ""}
                    </p>
                    <HideTopicButton id={topic.id} name={topic.name} hidden={topic.hidden} />
                    <MergeTopicForm id={topic.id} name={topic.name} targets={all.filter((t) => t.id !== topic.id).map((t) => ({ id: t.id, name: t.name }))} />
                    <DeleteTopicButton id={topic.id} name={topic.name} used={topic.articleCount + topic.revisionCount} />
                  </div>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </AdminShell>
  );
}

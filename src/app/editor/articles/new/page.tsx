import type { Metadata } from "next";

import { AccessDenied } from "@/components/admin/admin-shell";
import { ArticleForm } from "@/components/editor/article-form";
import { EditorShell } from "@/components/editor/editor-shell";
import { listCategories } from "@/server/articles/articles";
import { topicChoicesByCategory } from "@/server/categories/topics";
import { getRequestContext, requirePageUser } from "@/server/request";

export const metadata: Metadata = { title: "記事を作成", robots: { index: false } };

const empty = {
  title: "",
  slug: "",
  categoryId: "",
  topic: "",
  sapo: "",
  coverImageUrl: "",
  coverImageAlt: "",
  coverImageCaption: "",
  keywords: "",
  readingTimeMinutes: "",
  body: "",
};

export default async function NewArticlePage() {
  const actor = await requirePageUser("/editor/articles/new");
  const role = actor.user.role;
  const canCreate = role === "system-admin" || role === "admin" || role === "reporter";
  const showAll = role !== "reporter" && role !== "member";
  const ctx = await getRequestContext();

  return (
    <EditorShell active="new" title="記事を作成" showAll={showAll} canCreate={canCreate}>
      {canCreate ? (
        <ArticleForm initial={empty} categories={listCategories(ctx)} topicChoices={topicChoicesByCategory(ctx.db)} slugLocked={false} canSubmit={false} />
      ) : (
        // The service refuses the save as well (403 + audit, AC-20.01).
        <AccessDenied />
      )}
    </EditorShell>
  );
}

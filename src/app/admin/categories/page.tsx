import type { Metadata } from "next";
import Link from "next/link";

import { AccessDenied, AdminShell, loadOrDeny } from "@/components/admin/admin-shell";
import { CreateCategoryForm, DeleteCategoryButton, EditCategoryForm, HideCategoryButton, MoveCategoryButtons } from "@/components/admin/category-forms";
import { Badge } from "@/components/ui/badge";
import { listCategoriesForAdmin } from "@/server/categories/categories";
import { getRequestContext, requirePageUser } from "@/server/request";

export const metadata: Metadata = { title: "カテゴリ管理", robots: { index: false } };

/** US-60: categories drive the navigation, the editor's category list and article URLs. */
export default async function AdminCategoriesPage() {
  const actor = await requirePageUser("/admin/categories");
  const ctx = await getRequestContext();
  const result = loadOrDeny(() => listCategoriesForAdmin(ctx, actor));

  return (
    <AdminShell active="/admin/categories" title="カテゴリ管理">
      {result.denied ? (
        <AccessDenied />
      ) : (
        <>
          <section aria-labelledby="new-category" className="flex flex-col gap-gutter-md rounded-sm border border-border bg-card p-gutter-lg">
            <h2 id="new-category" className="font-title text-title-lg text-foreground">
              カテゴリを追加
            </h2>
            <CreateCategoryForm />
          </section>

          <section aria-labelledby="category-list" className="flex flex-col gap-gutter-md">
            <h2 id="category-list" className="font-title text-title-lg text-foreground">
              カテゴリ一覧（ナビゲーションの表示順）
            </h2>
            <ol className="flex flex-col gap-gutter-sm">
              {result.data.map((category, index) => (
                <li key={category.id} className="flex flex-col gap-gutter-md rounded-sm border border-border bg-card p-gutter-md lg:flex-row lg:items-start">
                  <div className="flex shrink-0 items-center gap-gutter-sm lg:w-40 lg:flex-col lg:items-start">
                    <span className="font-mono text-mono-md text-on-surface-variant">#{index + 1}</span>
                    <MoveCategoryButtons id={category.id} name={category.name} isFirst={index === 0} isLast={index === result.data.length - 1} />
                    {category.hidden ? <Badge variant="secondary">非表示</Badge> : null}
                  </div>
                  <div className="min-w-0 flex-1">
                    <EditCategoryForm id={category.id} name={category.name} slug={category.slug} slugEditable={category.slugEditable} />
                  </div>
                  <div className="flex shrink-0 flex-col gap-gutter-sm lg:w-52">
                    <p className="font-body text-label-md text-on-surface-variant">
                      記事 {category.articleCount}件（公開中 {category.publishedCount}件）
                    </p>
                    <Link href={`/admin/categories/${category.id}`} className="font-label text-label-md text-primary hover:underline">
                      サブトピックを管理
                    </Link>
                    {category.hidden ? null : (
                      <Link href={`/category/${category.slug}`} className="font-label text-label-md text-primary hover:underline">
                        カテゴリページを見る
                      </Link>
                    )}
                    <HideCategoryButton id={category.id} name={category.name} hidden={category.hidden} />
                    <DeleteCategoryButton id={category.id} name={category.name} articleCount={category.articleCount} />
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </>
      )}
    </AdminShell>
  );
}

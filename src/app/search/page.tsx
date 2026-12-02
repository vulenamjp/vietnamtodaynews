import type { Metadata } from "next";
import Link from "next/link";

import { param } from "@/components/admin/filter-bar";
import { FormMessage } from "@/components/forms/form-parts";
import { SiteFrame } from "@/components/layout/site-frame";
import { ArticleRow } from "@/components/news/article-row";
import { Panel } from "@/components/news/panel";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { formatJst } from "@/lib/jst";
import { articleHref } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { listCategories } from "@/server/articles/articles";
import { isAppError } from "@/server/errors";
import { getCurrentActor, getRequestContext } from "@/server/request";
import { canSearchContent, searchContent, searchTitles, type SearchResult } from "@/server/search/search";
import { freeForMembers } from "@/server/reading/reading";

export const metadata: Metadata = { title: "記事検索", robots: { index: false } };

const PAGE_SIZE = 10;

/**
 * Search (US-46 / US-48). Title search for everyone; the 本文検索 option is
 * only offered to members with a plan in effect and editorial roles
 * (AC-48.02) — and the service refuses everyone else anyway (AC-48.03).
 */
export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const sp = await searchParams;
  const ctx = await getRequestContext();
  const actor = await getCurrentActor();
  const contentAllowed = canSearchContent(ctx, actor);
  const free = freeForMembers(ctx.config);
  const q = param(sp.q) ?? "";
  const mode = param(sp.mode) === "content" ? "content" : "title";
  const query = {
    q,
    categoryId: param(sp.category),
    from: param(sp.from),
    to: param(sp.to),
    sort: param(sp.sort) === "newest" ? ("newest" as const) : ("relevance" as const),
    page: Math.max(1, Number(param(sp.page) ?? 1) || 1),
    pageSize: PAGE_SIZE,
  };
  const categories = listCategories(ctx);

  let result: SearchResult | null = null;
  let error: string | null = null;
  if (q.trim()) {
    try {
      result = mode === "content" ? searchContent(ctx, actor, query) : searchTitles(ctx, query);
    } catch (e) {
      if (!isAppError(e)) throw e;
      error = e.message;
    }
  }

  const pageHref = (page: number) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries({ q, mode, category: query.categoryId, from: query.from, to: query.to, sort: mode === "content" ? query.sort : undefined })) {
      if (value) params.set(key, value);
    }
    if (page > 1) params.set("page", String(page));
    return `/search?${params.toString()}`;
  };
  const pages = result ? Math.max(1, Math.ceil(result.total / PAGE_SIZE)) : 1;
  const fieldClass = "h-9 rounded-sm bg-surface-lowest";

  return (
    <SiteFrame ticker={null}>
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-gutter-md px-page-margin py-gutter-lg">
        <h1 className="font-headline text-headline-md text-foreground lg:text-headline-lg">記事検索</h1>

        <Panel className="gap-gutter-sm">
          <form action="/search" method="get" role="search" className="flex flex-col gap-gutter-sm">
            <div className="flex flex-wrap items-end gap-gutter-sm">
              <div className="flex min-w-0 flex-1 flex-col gap-gutter-xs">
                <Label htmlFor="search-q" className="font-label text-label-md text-on-surface-variant">
                  キーワード
                </Label>
                <Input id="search-q" name="q" defaultValue={q} placeholder="例：半導体" maxLength={100} className={fieldClass} />
              </div>
              <Button type="submit" className="h-9">
                検索
              </Button>
            </div>

            {contentAllowed ? (
              <fieldset className="flex flex-wrap items-center gap-gutter-md font-body text-body-md">
                <legend className="sr-only">検索対象</legend>
                <label className="flex min-h-11 items-center gap-gutter-xs lg:min-h-0">
                  <input type="radio" name="mode" value="title" defaultChecked={mode === "title"} />
                  タイトル
                </label>
                <label className="flex min-h-11 items-center gap-gutter-xs lg:min-h-0">
                  <input type="radio" name="mode" value="content" defaultChecked={mode === "content"} />
                  本文（タイトルを含む）
                </label>
              </fieldset>
            ) : (
              // Title search is the only mode here: no lone radio, and no content option at all (AC-48.02).
              <p className="font-label text-label-md text-on-surface-variant">
                <input type="hidden" name="mode" value="title" />
                記事のタイトルから検索します。
                {free ? (
                  actor.kind === "anonymous" ? (
                    <>本文検索は<Link href="/register" className="text-primary underline">会員（登録無料）</Link>の方がご利用いただけます。</>
                  ) : (
                    <>本文検索は<Link href="/account" className="text-primary underline">メールアドレスの確認</Link>後にご利用いただけます。</>
                  )
                ) : (
                  <>本文検索は<Link href="/subscribe" className="text-primary underline">電子版スタンダード</Link>のご契約者がご利用いただけます。</>
                )}
              </p>
            )}

            <div className="flex flex-wrap items-end gap-gutter-sm">
              <div className="flex flex-col gap-gutter-xs">
                <Label htmlFor="search-category" className="font-label text-label-md text-on-surface-variant">
                  カテゴリ
                </Label>
                <NativeSelect id="search-category" name="category" defaultValue={query.categoryId ?? ""} className="[&_select]:h-9 [&_select]:rounded-sm [&_select]:bg-surface-lowest">
                  <NativeSelectOption value="">すべて</NativeSelectOption>
                  {categories.map((c) => (
                    <NativeSelectOption key={c.id} value={c.id}>
                      {c.name}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <Label htmlFor="search-from" className="font-label text-label-md text-on-surface-variant">
                  公開日（から）
                </Label>
                <Input id="search-from" name="from" type="date" defaultValue={query.from} className={fieldClass} />
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <Label htmlFor="search-to" className="font-label text-label-md text-on-surface-variant">
                  公開日（まで）
                </Label>
                <Input id="search-to" name="to" type="date" defaultValue={query.to} className={fieldClass} />
              </div>
              {contentAllowed ? (
                <div className="flex flex-col gap-gutter-xs">
                  <Label htmlFor="search-sort" className="font-label text-label-md text-on-surface-variant">
                    並び順（本文検索）
                  </Label>
                  <NativeSelect id="search-sort" name="sort" defaultValue={query.sort} className="[&_select]:h-9 [&_select]:rounded-sm [&_select]:bg-surface-lowest">
                    <NativeSelectOption value="relevance">関連度順</NativeSelectOption>
                    <NativeSelectOption value="newest">新着順</NativeSelectOption>
                  </NativeSelect>
                </div>
              ) : null}
            </div>
          </form>
        </Panel>

        {error ? <FormMessage state={{ ok: false, message: error }} /> : null}

        {result ? (
          <section aria-label="検索結果" className="flex flex-col gap-gutter-sm">
            <p className="font-label text-label-md text-on-surface-variant">
              「{q}」の{mode === "content" ? "本文" : "タイトル"}検索結果：{result.total}件
            </p>
            {result.hits.length === 0 ? (
              <Panel className="items-center py-gutter-lg text-center font-body text-body-md text-on-surface-variant">該当する記事は見つかりませんでした。</Panel>
            ) : (
              <Panel>
                <ul className="flex flex-col divide-y divide-border">
                  {result.hits.map((hit) => (
                    <li key={hit.id} className="flex flex-col gap-gutter-xs py-gutter-md first:pt-gutter-xs last:pb-gutter-xs">
                      <ArticleRow
                        href={articleHref(hit.slug)}
                        category={hit.categoryName ?? ""}
                        time={formatJst(hit.publishedAt)}
                        title={hit.title}
                        dek={hit.excerptHtml ? undefined : (hit.sapo ?? undefined)}
                        image={hit.image ?? undefined}
                        imageAlt={hit.imageAlt}
                        size="md"
                      />
                      {hit.excerptHtml ? (
                        // Built server-side from escaped text; only <mark> is inserted (AC-48.05).
                        <p className="search-excerpt font-body text-body-md text-on-surface-variant" dangerouslySetInnerHTML={{ __html: hit.excerptHtml }} />
                      ) : null}
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
            {pages > 1 ? (
              <nav aria-label="ページ送り" className="flex items-center justify-center gap-gutter-sm">
                {result.page > 1 ? (
                  <Link href={pageHref(result.page - 1)} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "bg-surface-lowest")}>
                    前へ
                  </Link>
                ) : null}
                <span className="font-label text-label-md text-on-surface-variant">
                  {result.page} / {pages}
                </span>
                {result.page < pages ? (
                  <Link href={pageHref(result.page + 1)} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "bg-surface-lowest")}>
                    次へ
                  </Link>
                ) : null}
              </nav>
            ) : null}
          </section>
        ) : null}
      </main>
    </SiteFrame>
  );
}

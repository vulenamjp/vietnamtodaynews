import type { Metadata } from "next";

import { AccountShell } from "@/components/account/account-shell";
import { ArticleRow } from "@/components/news/article-row";
import { formatJst } from "@/lib/jst";
import { articleHref } from "@/lib/routes";
import { listSaved } from "@/server/reading/reading";
import { getRequestContext, requirePageUser } from "@/server/request";

export const metadata: Metadata = { title: "保存した記事", robots: { index: false } };

/** The member's own saved articles; unpublished ones are hidden (AC-43.03, AC-43.08). */
export default async function SavedArticlesPage() {
  const actor = await requirePageUser("/account/saved");
  const cards = listSaved(await getRequestContext(), actor);

  return (
    <AccountShell active="/account/saved" title="保存した記事">
      {cards.length === 0 ? (
        <p className="rounded-sm border border-border bg-card p-gutter-lg text-center font-body text-body-md text-on-surface-variant">
          保存した記事はまだありません。記事ページの「記事を保存」から追加できます。
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-sm border border-border bg-card px-gutter-md">
          {cards.map((card) => (
            <li key={card.id} className="py-gutter-md">
              <ArticleRow
                href={articleHref(card.slug)}
                category={card.categoryName ?? ""}
                time={formatJst(card.publishedAt)}
                title={card.title}
                dek={card.sapo ?? undefined}
                image={card.image ?? undefined}
                imageAlt={card.imageAlt}
                badge={card.badge}
                size="md"
              />
            </li>
          ))}
        </ul>
      )}
    </AccountShell>
  );
}

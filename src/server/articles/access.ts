import "server-only";

import type { Article, ArticleRevision, Role, User } from "@/server/db/schema";

/**
 * Article permission rules (PERM-05 … PERM-13) as pure functions, shared by
 * the services (enforcement) and the editor UI (which buttons to show).
 */

export const authorRoles = ["system-admin", "admin", "reporter"] as const satisfies readonly Role[];
export const editorialViewerRoles = ["system-admin", "admin", "reviewer", "reporter"] as const satisfies readonly Role[];

const isAdminRole = (role: Role) => role === "system-admin" || role === "admin";

/** PERM-05: who may see an unpublished article in the editorial tools. Others get 404. */
export function canSeeArticle(user: Pick<User, "id" | "role"> | null, article: Pick<Article, "authorId" | "status">): boolean {
  if (!user) return false;
  if (article.status === "deleted") return isAdminRole(user.role);
  if (isAdminRole(user.role) || user.role === "reviewer") return true;
  return user.role === "reporter" && article.authorId === user.id;
}

/** PERM-07/08/09/13: owner reporter, admin or system admin. */
export function canAuthor(user: Pick<User, "id" | "role">, article: Pick<Article, "authorId">): boolean {
  if (isAdminRole(user.role)) return true;
  return user.role === "reporter" && article.authorId === user.id;
}

export type DeleteCheck = { allowed: true } | { allowed: false; reason: string; kind: "forbidden" | "state" };

/** PERM-10/11 + TRANS-15/16. */
export function deleteCheck(user: Pick<User, "id" | "role">, article: Pick<Article, "authorId" | "status">): DeleteCheck {
  if (!canAuthor(user, article)) return { allowed: false, kind: "forbidden", reason: "この記事を削除する権限がありません。" };
  if (article.status === "published" && !isAdminRole(user.role)) {
    return { allowed: false, kind: "forbidden", reason: "公開中の記事は記者が削除できません。削除が必要な場合は管理者に依頼してください。" };
  }
  if (article.status === "in_review" || article.status === "approved" || article.status === "scheduled") {
    return { allowed: false, kind: "state", reason: "審査中・承認済み・公開予約中の記事は、下書きに戻してから削除してください。" };
  }
  if (article.status === "deleted") return { allowed: false, kind: "state", reason: "この記事はすでに削除されています。" };
  return { allowed: true };
}

export const withdrawableStatuses = ["in_review", "approved", "scheduled", "unpublished"] as const;

/** Everything the editor screen may offer for one article. */
export function articleActions(user: Pick<User, "id" | "role">, article: Article, revision: ArticleRevision | null) {
  const author = canAuthor(user, article);
  const del = deleteCheck(user, article);
  return {
    /** Owner reporter, admin or system admin: sees the authoring controls (possibly disabled). */
    author,
    edit: author && article.status === "draft",
    submit: author && article.status === "draft",
    withdraw: author && (withdrawableStatuses as readonly string[]).includes(article.status),
    delete: del.allowed,
    /** Shown on a disabled delete button (AC-22.07). */
    deleteBlockedReason: del.allowed ? null : del.reason,
    createRevision: author && article.status === "published" && !revision,
    editRevision: author && revision?.status === "rev_draft",
    submitRevision: author && revision?.status === "rev_draft",
    cancelRevision: author && revision?.status === "rev_draft",
    restore: isAdminRole(user.role) && article.status === "deleted",
  };
}
export type ArticleActions = ReturnType<typeof articleActions>;

export const articleStatusLabels: Record<Article["status"], string> = {
  draft: "下書き",
  in_review: "審査中",
  approved: "承認済み",
  scheduled: "公開予約",
  published: "公開中",
  unpublished: "非公開",
  deleted: "削除済み",
};

export const revisionStatusLabels: Record<ArticleRevision["status"], string> = {
  rev_draft: "修正版・下書き",
  rev_in_review: "修正版・審査中",
  rev_approved: "修正版・承認済み",
  rev_scheduled: "修正版・公開予約",
};

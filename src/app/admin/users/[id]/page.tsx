import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PlanSummary } from "@/components/account/plan-status";
import { Section } from "@/components/account/account-shell";
import {
  ActivatePlanForm,
  ButtonActionForm,
  CancelPlanForm,
  ChangeRoleForm,
  DeleteAccountForm,
  EditAccountForm,
  RenewPlanForm,
} from "@/components/admin/admin-forms";
import { AccessDenied, AdminShell, loadOrDeny } from "@/components/admin/admin-shell";
import { ApiTokenPanel } from "@/components/admin/api-token-panel";
import { param } from "@/components/admin/filter-bar";
import { FormMessage } from "@/components/forms/form-parts";
import { Badge } from "@/components/ui/badge";
import { getUserDetail } from "@/server/accounts/accounts";
import { roleLabels } from "@/server/accounts/permissions";
import { listApiTokens } from "@/server/api-tokens/api-tokens";
import { isAppError } from "@/server/errors";
import { jstToday } from "@/server/plans/dates";
import { getRequestContext, requirePageUser } from "@/server/request";

export const metadata: Metadata = { title: "ユーザー詳細", robots: { index: false } };

const notices: Record<string, string> = {
  updated: "アカウント情報を更新しました。",
  locked: "アカウントをロックしました。ログインはすべて解除されました。",
  unlocked: "ロックを解除しました。",
  role: "ロールを変更しました。対象ユーザーのログインは解除されました。",
  activated: "プランを有効化しました。",
  renewed: "プランを更新しました。",
  cancelled: "プランを解約しました。",
};

const dateTime = new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", dateStyle: "medium", timeStyle: "short" });

export default async function AdminUserDetailPage({ params, searchParams }: PageProps<"/admin/users/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const actor = await requirePageUser(`/admin/users/${id}`);
  const ctx = await getRequestContext();

  let result;
  try {
    result = loadOrDeny(() => getUserDetail(ctx, actor, id));
  } catch (error) {
    if (isAppError(error) && error.code === "not_found") notFound();
    throw error;
  }
  if (result.denied) {
    return (
      <AdminShell active="/admin/users" title="ユーザー詳細">
        <AccessDenied />
      </AdminShell>
    );
  }

  const { user, plan, allowed, assignableRoles: roles, isSelf } = result.data;
  const readOnly = !Object.values(allowed).some(Boolean);
  const roleOptions = roles.map((role) => ({ value: role, label: roleLabels[role] }));

  return (
    <AdminShell
      active="/admin/users"
      title={user.displayName ? `${user.displayName}` : user.email}
      actions={
        <Link href="/admin/users" className="font-label text-label-lg text-primary hover:underline">
          一覧へ戻る
        </Link>
      }
    >
      {param(sp.created) ? <FormMessage state={{ ok: true, message: "アカウントを作成し、パスワード設定用のリンクを送信しました。" }} /> : null}
      {notices[param(sp.notice) ?? ""] ? <FormMessage state={{ ok: true, message: notices[param(sp.notice)!] }} /> : null}
      {readOnly ? (
        // AC-12.01/02: admins see admin and system admin accounts read-only.
        <FormMessage state={{ ok: true, message: "このアカウントは閲覧のみ可能です（操作する権限がありません）。" }} />
      ) : null}

      <div className="grid gap-gutter-lg lg:grid-cols-2">
        <Section title="基本情報">
          <dl className="grid gap-gutter-xs font-body text-body-md sm:grid-cols-[9rem_1fr]">
            <dt className="font-label text-label-md text-on-surface-variant">メールアドレス</dt>
            <dd className="break-all">{user.email}</dd>
            <dt className="font-label text-label-md text-on-surface-variant">ロール</dt>
            <dd>{roleLabels[user.role]}</dd>
            <dt className="font-label text-label-md text-on-surface-variant">状態</dt>
            <dd>
              <Badge variant={user.status === "locked" ? "destructive" : "outline"} className="rounded-sm">
                {user.status === "locked" ? "ロック中" : "有効"}
              </Badge>
            </dd>
            <dt className="font-label text-label-md text-on-surface-variant">メール確認</dt>
            <dd>{user.emailVerified ? "確認済み" : "未確認"}</dd>
            <dt className="font-label text-label-md text-on-surface-variant">作成日時</dt>
            <dd className="font-mono text-mono-md">{dateTime.format(user.createdAt)}</dd>
            <dt className="font-label text-label-md text-on-surface-variant">最終ログイン</dt>
            <dd className="font-mono text-mono-md">{user.lastLoginAt ? dateTime.format(user.lastLoginAt) : "—"}</dd>
          </dl>
          {allowed.update ? <EditAccountForm userId={user.id} email={user.email} displayName={user.displayName ?? ""} /> : null}
        </Section>

        {readOnly ? null : (
          <Section title="アカウント操作">
            {allowed.change_role ? <ChangeRoleForm userId={user.id} current={user.role} roles={roleOptions} /> : null}
            {user.status === "locked" && allowed.unlock ? (
              <ButtonActionForm kind="lock" userId={user.id} locked={false} label="ロックを解除" />
            ) : null}
            {user.status === "active" && allowed.lock ? (
              <ButtonActionForm
                kind="lock"
                userId={user.id}
                locked
                label="アカウントをロック"
                description={`ロックするとログインはすべて即時に解除されます。${isSelf ? "（ご自身のアカウントです）" : ""}所有する記事の状態は変わりません。`}
              />
            ) : null}
            {allowed.send_password_reset ? (
              <ButtonActionForm
                kind="reset"
                userId={user.id}
                label="パスワード再設定リンクを送信"
                description="管理者がパスワードを直接設定することはできません。本人宛てに再設定リンク（60分有効・1回のみ）を送信します。"
              />
            ) : null}
          </Section>
        )}
      </div>

      {plan ? (
        <Section title="プラン" id="plan">
          <PlanSummary plan={plan} showActions={false} />
          {plan.note ? <p className="font-body text-body-md text-on-surface-variant">メモ：{plan.note}</p> : null}
          {plan.cancelReason ? <p className="font-body text-body-md text-on-surface-variant">解約理由：{plan.cancelReason}</p> : null}
          <div className="grid gap-gutter-lg lg:grid-cols-3">
            {plan.pendingRequest ? (
              <div className="flex flex-col gap-gutter-sm">
                <h3 className="font-title text-title-md">お申し込みの有効化</h3>
                <ActivatePlanForm userId={user.id} requestId={plan.pendingRequest.id} cycle={plan.pendingRequest.cycle} today={jstToday(ctx.now)} />
              </div>
            ) : null}
            {plan.status !== "none" && plan.startedOn ? (
              <div className="flex flex-col gap-gutter-sm">
                <h3 className="font-title text-title-md">更新</h3>
                <RenewPlanForm userId={user.id} cycle={plan.cycle ?? "monthly"} />
              </div>
            ) : null}
            {plan.status === "active" ? (
              <div className="flex flex-col gap-gutter-sm">
                <h3 className="font-title text-title-md">解約</h3>
                <CancelPlanForm userId={user.id} />
              </div>
            ) : null}
          </div>
        </Section>
      ) : null}

      {user.role === "reporter" && !readOnly ? (
        <Section title="APIトークン（AI執筆ツール用）" id="api-tokens">
          <ApiTokenPanel
            userId={user.id}
            days={ctx.config.editorApi.tokenDays}
            tokens={listApiTokens(ctx, actor, user.id).map((t) => ({
              id: t.id,
              name: t.name,
              prefix: t.prefix,
              state: t.state,
              createdAt: dateTime.format(t.createdAt),
              expiresAt: dateTime.format(t.expiresAt),
              lastUsedAt: t.lastUsedAt ? dateTime.format(t.lastUsedAt) : null,
            }))}
          />
        </Section>
      ) : null}

      {allowed.delete ? (
        <Section title="アカウントの削除">
          <DeleteAccountForm userId={user.id} email={user.email} />
        </Section>
      ) : null}
    </AdminShell>
  );
}

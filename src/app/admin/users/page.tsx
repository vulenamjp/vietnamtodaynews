import type { Metadata } from "next";
import Link from "next/link";

import { PlanStatusBadge } from "@/components/account/plan-status";
import { AccessDenied, AdminShell, loadOrDeny, Pager } from "@/components/admin/admin-shell";
import { FilterBar, param } from "@/components/admin/filter-bar";
import { FormMessage } from "@/components/forms/form-parts";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { listUsers, type UserListQuery } from "@/server/accounts/accounts";
import { roleLabels } from "@/server/accounts/permissions";
import { roles } from "@/server/db/schema";
import { planStatuses, planStatusLabels } from "@/server/plans/plans";
import { getRequestContext, requirePageUser } from "@/server/request";

export const metadata: Metadata = { title: "ユーザー管理", robots: { index: false } };

const dateTime = new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", dateStyle: "medium", timeStyle: "short" });

export default async function AdminUsersPage({ searchParams }: PageProps<"/admin/users">) {
  const actor = await requirePageUser("/admin/users");
  const sp = await searchParams;
  const params = {
    role: param(sp.role),
    status: param(sp.status),
    planStatus: param(sp.planStatus),
    q: param(sp.q),
  };
  const page = Number(param(sp.page) ?? 1) || 1;
  const ctx = await getRequestContext();
  const result = loadOrDeny(() => listUsers(ctx, actor, { ...params, page } as UserListQuery));

  return (
    <AdminShell
      active="/admin/users"
      title="ユーザー管理"
      actions={
        result.denied ? null : (
          <Link href="/admin/users/new" className={buttonVariants()}>
            新規アカウント
          </Link>
        )
      }
    >
      {result.denied ? (
        <AccessDenied />
      ) : (
        <>
          {param(sp.deleted) ? <FormMessage state={{ ok: true, message: "アカウントを削除しました。" }} /> : null}
          <FilterBar
            action="/admin/users"
            fields={[
              { kind: "text", name: "q", label: "メールアドレス・名前", value: params.q, placeholder: "部分一致で検索" },
              { kind: "select", name: "role", label: "ロール", value: params.role, options: roles.map((r) => ({ value: r, label: roleLabels[r] })) },
              { kind: "select", name: "status", label: "アカウント状態", value: params.status, options: [{ value: "active", label: "有効" }, { value: "locked", label: "ロック中" }] },
              { kind: "select", name: "planStatus", label: "プラン状態", value: params.planStatus, options: planStatuses.map((s) => ({ value: s, label: planStatusLabels[s] })) },
            ]}
          />

          {result.data.rows.length === 0 ? (
            <p className="rounded-sm border border-border bg-card p-gutter-lg text-center font-body text-body-md text-on-surface-variant">
              条件に一致するユーザーは見つかりませんでした。
            </p>
          ) : (
            <div className="overflow-x-auto rounded-sm border border-border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>メールアドレス / 名前</TableHead>
                    <TableHead>ロール</TableHead>
                    <TableHead>状態</TableHead>
                    <TableHead>プラン</TableHead>
                    <TableHead>最終ログイン</TableHead>
                    <TableHead className="text-right">操作</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {result.data.rows.map((row) => {
                    const readOnly = !Object.values(row.allowed).some(Boolean);
                    return (
                      <TableRow key={row.id}>
                        <TableCell>
                          <div className="flex flex-col">
                            <span className="font-label text-label-lg text-foreground">{row.email}</span>
                            <span className="font-body text-label-md text-on-surface-variant">
                              {row.displayName ?? "—"}
                              {row.emailVerified ? "" : "（メール未確認）"}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell>{roleLabels[row.role]}</TableCell>
                        <TableCell>
                          <Badge variant={row.status === "locked" ? "destructive" : "outline"} className="rounded-sm">
                            {row.status === "locked" ? "ロック中" : "有効"}
                          </Badge>
                        </TableCell>
                        <TableCell>{row.role === "member" ? <PlanStatusBadge status={row.planStatus} /> : "—"}</TableCell>
                        <TableCell className="whitespace-nowrap font-mono text-mono-md">{row.lastLoginAt ? dateTime.format(row.lastLoginAt) : "—"}</TableCell>
                        <TableCell className="text-right">
                          <Link href={`/admin/users/${row.id}`} className="font-label text-label-md text-primary hover:underline">
                            {readOnly ? "閲覧（読み取り専用）" : "詳細・編集"}
                          </Link>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
          <Pager path="/admin/users" params={params} page={result.data.page} pageSize={result.data.pageSize} total={result.data.total} />
        </>
      )}
    </AdminShell>
  );
}

import type { Metadata } from "next";
import Link from "next/link";

import { formatJstDate, PlanStatusBadge } from "@/components/account/plan-status";
import { AccessDenied, AdminShell, loadOrDeny, Pager } from "@/components/admin/admin-shell";
import { FilterBar, param } from "@/components/admin/filter-bar";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { planCycleLabels, planStatuses, planStatusLabels, listPlans, type PlanListQuery } from "@/server/plans/plans";
import { getRequestContext, requirePageUser } from "@/server/request";

export const metadata: Metadata = { title: "プラン管理", robots: { index: false } };

const dateTime = new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", dateStyle: "medium", timeStyle: "short" });

export default async function AdminPlansPage({ searchParams }: PageProps<"/admin/plans">) {
  const actor = await requirePageUser("/admin/plans");
  const sp = await searchParams;
  // Pending requests first: that is the daily queue (AC-16.01).
  const params = { status: param(sp.status) ?? (sp.status === undefined ? "pending" : undefined), cycle: param(sp.cycle) };
  const page = Number(param(sp.page) ?? 1) || 1;
  const ctx = await getRequestContext();
  const result = loadOrDeny(() => listPlans(ctx, actor, { ...params, page } as PlanListQuery));

  return (
    <AdminShell active="/admin/plans" title="プラン管理">
      {result.denied ? (
        <AccessDenied />
      ) : (
        <>
          <FilterBar
            action="/admin/plans"
            fields={[
              { kind: "select", name: "status", label: "状態", value: params.status, options: planStatuses.filter((s) => s !== "none").map((s) => ({ value: s, label: planStatusLabels[s] })) },
              { kind: "select", name: "cycle", label: "期間", value: params.cycle, options: [{ value: "monthly", label: "月額" }, { value: "yearly", label: "年額" }] },
            ]}
          />
          {result.data.rows.length === 0 ? (
            <p className="rounded-sm border border-border bg-card p-gutter-lg text-center font-body text-body-md text-on-surface-variant">該当するプランはありません。</p>
          ) : (
            <div className="overflow-x-auto rounded-sm border border-border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>会員</TableHead>
                    <TableHead>状態</TableHead>
                    <TableHead>期間</TableHead>
                    <TableHead>開始日</TableHead>
                    <TableHead>有効期限</TableHead>
                    <TableHead>申込日時</TableHead>
                    <TableHead className="text-right">操作</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {result.data.rows.map((row) => (
                    <TableRow key={row.userId}>
                      <TableCell>
                        <div className="flex flex-col">
                          <span className="font-label text-label-lg">{row.email}</span>
                          <span className="font-body text-label-md text-on-surface-variant">{row.displayName ?? "—"}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <PlanStatusBadge status={row.status} />
                      </TableCell>
                      <TableCell>{row.cycle ? planCycleLabels[row.cycle] : "—"}</TableCell>
                      <TableCell>{row.status === "pending" ? "—" : formatJstDate(row.startedOn)}</TableCell>
                      <TableCell>{row.status === "pending" ? "—" : formatJstDate(row.expiresOn)}</TableCell>
                      <TableCell className="whitespace-nowrap font-mono text-mono-md">{row.requestedAt && row.status === "pending" ? dateTime.format(row.requestedAt) : "—"}</TableCell>
                      <TableCell className="text-right">
                        <Link href={`/admin/users/${row.userId}#plan`} className="font-label text-label-md text-primary hover:underline">
                          {row.status === "pending" ? "有効化する" : "管理"}
                        </Link>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <Pager path="/admin/plans" params={params} page={result.data.page} pageSize={result.data.pageSize} total={result.data.total} />
        </>
      )}
    </AdminShell>
  );
}

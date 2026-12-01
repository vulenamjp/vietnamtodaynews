import type { Metadata } from "next";

import { AccessDenied, AdminShell, loadOrDeny, Pager } from "@/components/admin/admin-shell";
import { FilterBar, param } from "@/components/admin/filter-bar";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { auditActions } from "@/server/audit/audit-log";
import { viewAuditLog } from "@/server/audit/audit-view";
import { getRequestContext, requirePageUser } from "@/server/request";

export const metadata: Metadata = { title: "監査ログ", robots: { index: false } };

const dateTime = new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", dateStyle: "short", timeStyle: "medium" });
const allActions = Object.values(auditActions).flat();

/** Read-only audit log (US-14). There is deliberately no edit or delete control (AC-14.09). */
export default async function AdminAuditPage({ searchParams }: PageProps<"/admin/audit">) {
  const actor = await requirePageUser("/admin/audit");
  const sp = await searchParams;
  const params = { actor: param(sp.actor), action: param(sp.action), result: param(sp.result), target: param(sp.target) };
  const page = Number(param(sp.page) ?? 1) || 1;
  const ctx = await getRequestContext();
  const result = loadOrDeny(() =>
    viewAuditLog(ctx, actor, { ...params, result: params.result as "success" | "denied" | undefined, page })
  );

  return (
    <AdminShell active="/admin/audit" title="監査ログ">
      {result.denied ? (
        <AccessDenied />
      ) : (
        <>
          <FilterBar
            action="/admin/audit"
            fields={[
              { kind: "text", name: "actor", label: "実行者", value: params.actor, placeholder: "メールアドレス・system など" },
              { kind: "select", name: "action", label: "操作", value: params.action, options: allActions.map((a) => ({ value: a, label: a })) },
              { kind: "select", name: "result", label: "結果", value: params.result, options: [{ value: "success", label: "成功" }, { value: "denied", label: "拒否" }] },
              { kind: "text", name: "target", label: "対象", value: params.target, placeholder: "ID・メールアドレス・スラッグ" },
            ]}
          />
          <div className="overflow-x-auto rounded-sm border border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>日時（JST）</TableHead>
                  <TableHead>実行者</TableHead>
                  <TableHead>操作</TableHead>
                  <TableHead>対象</TableHead>
                  <TableHead>結果</TableHead>
                  <TableHead>メモ・理由</TableHead>
                  <TableHead>IP</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {result.data.rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="whitespace-nowrap font-mono text-mono-md">{dateTime.format(row.occurredAt)}</TableCell>
                    <TableCell className="max-w-56 truncate">{row.actorLabel}</TableCell>
                    <TableCell className="font-mono text-mono-md">{row.action}</TableCell>
                    <TableCell className="max-w-56 truncate">
                      {row.targetType}
                      {row.targetLabel ? `: ${row.targetLabel}` : row.targetId ? `: ${row.targetId}` : ""}
                    </TableCell>
                    <TableCell>
                      <Badge variant={row.result === "denied" ? "destructive" : "outline"} className="rounded-sm">
                        {row.result === "denied" ? "拒否" : "成功"}
                      </Badge>
                    </TableCell>
                    <TableCell className="max-w-72 whitespace-normal">{row.note ?? "—"}</TableCell>
                    <TableCell className="font-mono text-mono-md">{row.ip ?? "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Pager path="/admin/audit" params={params} page={result.data.page} pageSize={result.data.pageSize} total={result.data.total} />
        </>
      )}
    </AdminShell>
  );
}

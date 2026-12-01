"use client";

import { useActionState, useState } from "react";

import { issueApiTokenAction, revokeApiTokenAction, type IssueTokenState } from "@/app/actions/api-tokens";
import { FormMessage, initialFormState, SubmitButton, TextField } from "@/components/forms/form-parts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export type ApiTokenRow = {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  expiresAt: string;
  lastUsedAt: string | null;
  state: "active" | "expired" | "revoked";
};

const stateLabels: Record<ApiTokenRow["state"], string> = { active: "有効", expired: "期限切れ", revoked: "無効化済み" };

/** Admin panel on a reporter's page: issue (shown once), list and revoke editor API tokens (US-74). */
export function ApiTokenPanel({ userId, tokens, days }: { userId: string; tokens: ApiTokenRow[]; days: number }) {
  const [state, action, pending] = useActionState<IssueTokenState, FormData>(issueApiTokenAction, initialFormState);
  const [copied, setCopied] = useState(false);

  return (
    <div className="flex flex-col gap-gutter-md">
      <p className="font-body text-body-md text-on-surface-variant">
        AIライティングツール（Claude Code など）がこの記者として下書きを作成・審査提出するためのトークンです。公開はできません。作成された記事には「AI支援」の印が付き、審査担当者にだけ表示されます。有効期限は{days}日です。
      </p>

      <form action={action} className="flex flex-col gap-gutter-sm sm:flex-row sm:items-end">
        <input type="hidden" name="userId" value={userId} />
        <TextField name="name" label="用途" placeholder="例：Claude Code" defaultValue={state.values?.name} error={state.fields?.name} className="flex-1" />
        <SubmitButton pending={pending}>トークンを発行</SubmitButton>
      </form>
      <FormMessage state={state} />
      {state.token ? (
        <div className="flex flex-col gap-gutter-xs rounded-sm border border-primary/40 bg-primary/5 p-gutter-sm">
          <code className="break-all font-mono text-mono-md">{state.token}</code>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="self-start"
            onClick={() => navigator.clipboard.writeText(state.token!).then(() => setCopied(true))}
          >
            {copied ? "コピーしました" : "コピー"}
          </Button>
        </div>
      ) : null}

      {tokens.length ? (
        <ul className="flex flex-col divide-y divide-border">
          {tokens.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-gutter-sm py-gutter-sm">
              <div className="flex flex-col gap-gutter-xs">
                <span className="flex items-center gap-gutter-xs font-title text-title-md">
                  {t.name}
                  <Badge variant={t.state === "active" ? "outline" : "secondary"} className="rounded-sm">
                    {stateLabels[t.state]}
                  </Badge>
                </span>
                <span className="font-mono text-mono-md text-on-surface-variant">
                  {t.prefix}… · 発行 {t.createdAt} · 期限 {t.expiresAt} · 最終利用 {t.lastUsedAt ?? "—"}
                </span>
              </div>
              {t.state === "active" ? <RevokeButton tokenId={t.id} /> : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="font-body text-body-md text-on-surface-variant">発行済みのトークンはありません。</p>
      )}
    </div>
  );
}

function RevokeButton({ tokenId }: { tokenId: string }) {
  const [state, action, pending] = useActionState(revokeApiTokenAction, initialFormState);
  return (
    <form action={action} className="flex flex-col items-end gap-gutter-xs">
      <input type="hidden" name="tokenId" value={tokenId} />
      <Button type="submit" variant="destructive" size="sm" disabled={pending}>
        無効にする
      </Button>
      {state.ok === false ? <FormMessage state={state} /> : null}
    </form>
  );
}

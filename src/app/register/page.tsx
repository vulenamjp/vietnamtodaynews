import type { Metadata } from "next";
import Link from "next/link";

import { AuthShell } from "@/components/auth/auth-shell";
import { RegisterForm } from "@/components/auth/auth-forms";
import { FormMessage } from "@/components/forms/form-parts";
import { issueFormToken } from "@/server/auth/bot-guard";
import { getConfig } from "@/server/config";
import { getCurrentActor } from "@/server/request";

export const metadata: Metadata = { title: "会員登録" };

export default async function RegisterPage() {
  const actor = await getCurrentActor();
  const { points } = getConfig();
  return (
    <AuthShell
      title="会員登録"
      description="メールアドレスで無料の会員アカウントを作成できます。"
      footer={
        <>
          <span className="font-body text-body-md text-on-surface-variant">すでにアカウントをお持ちの方</span>
          <Link href="/login" className="font-label text-label-lg text-primary hover:underline">
            ログイン
          </Link>
        </>
      }
    >
      {actor.kind === "user" ? (
        // AC-03.08 (agreed): no new account from inside a signed-in session.
        <FormMessage state={{ ok: false, message: "ログイン中は新しいアカウントを登録できません。ログアウトしてからお手続きください。" }} />
      ) : (
        <>
          {points.signupBonus > 0 ? (
            // US-71 campaign notice (AC-71.04); numbers come from the configuration.
            <p role="note" className="rounded-sm border border-primary/40 bg-primary/5 p-gutter-sm font-body text-body-md text-foreground">
              <strong>新規登録特典：</strong>キャンペーン期間中にメールアドレスの確認を完了すると<strong>{points.signupBonus}ポイント</strong>
              を進呈します。{points.perPremiumMonth}ポイントで有料会員1か月分と交換できます（お支払いは不要です）。
            </p>
          ) : null}
          {/* The terms consent checkbox is part of the form. */}
          <RegisterForm minLength={getConfig().auth.passwordMinLength} formToken={issueFormToken(getConfig(), new Date())} />
        </>
      )}
    </AuthShell>
  );
}

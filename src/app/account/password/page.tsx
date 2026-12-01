import type { Metadata } from "next";

import { AccountShell, Section } from "@/components/account/account-shell";
import { ChangePasswordForm } from "@/components/auth/auth-forms";
import { FormMessage } from "@/components/forms/form-parts";
import { getConfig } from "@/server/config";
import { requirePageUser } from "@/server/request";

export const metadata: Metadata = { title: "パスワード変更", robots: { index: false } };

export default async function ChangePasswordPage() {
  const { user } = await requirePageUser("/account/password");
  return (
    <AccountShell active="/account/password" title="パスワード変更">
      {user.mustChangePassword ? (
        // AC-15.08: nothing else is usable until the initial password is replaced.
        <FormMessage state={{ ok: false, message: "初回ログインのため、パスワードの変更が必要です。変更が完了するまで他の機能はご利用いただけません。" }} />
      ) : null}
      <Section title="新しいパスワードを設定">
        <p className="font-body text-body-md text-on-surface-variant">
          変更すると、この端末以外でのログインはすべて解除されます。
        </p>
        <ChangePasswordForm minLength={getConfig().auth.passwordMinLength} />
      </Section>
    </AccountShell>
  );
}

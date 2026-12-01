import type { Metadata } from "next";
import Link from "next/link";

import { AuthShell } from "@/components/auth/auth-shell";
import { ResetPasswordForm } from "@/components/auth/auth-forms";
import { FormMessage } from "@/components/forms/form-parts";
import { getConfig } from "@/server/config";

export const metadata: Metadata = { title: "新しいパスワードの設定", robots: { index: false } };

export default async function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  const { token } = await searchParams;
  return (
    <AuthShell
      title="新しいパスワードの設定"
      footer={
        <Link href="/forgot-password" className="font-label text-label-md text-primary hover:underline">
          リンクを再発行する
        </Link>
      }
    >
      {typeof token === "string" && token ? (
        <ResetPasswordForm token={token} minLength={getConfig().auth.passwordMinLength} />
      ) : (
        <FormMessage state={{ ok: false, message: "リンクが正しくありません。メールに記載されたリンクをもう一度開いてください。" }} />
      )}
    </AuthShell>
  );
}

import type { Metadata } from "next";
import Link from "next/link";

import { AuthShell } from "@/components/auth/auth-shell";
import { ForgotPasswordForm } from "@/components/auth/auth-forms";

export const metadata: Metadata = { title: "パスワードの再設定" };

export default function ForgotPasswordPage() {
  return (
    <AuthShell
      title="パスワードの再設定"
      description="ご登録のメールアドレスを入力してください。再設定用のリンクをお送りします。"
      footer={
        <Link href="/login" className="font-label text-label-lg text-primary hover:underline">
          ログインに戻る
        </Link>
      }
    >
      <ForgotPasswordForm />
    </AuthShell>
  );
}

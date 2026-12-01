import type { Metadata } from "next";

import { AuthShell } from "@/components/auth/auth-shell";
import { VerifyEmailForm } from "@/components/auth/auth-forms";
import { FormMessage } from "@/components/forms/form-parts";

export const metadata: Metadata = { title: "メールアドレスの確認", robots: { index: false } };

export default async function VerifyEmailPage({ searchParams }: PageProps<"/verify-email">) {
  const { token } = await searchParams;
  return (
    <AuthShell title="メールアドレスの確認" description="下のボタンを押して、メールアドレスの確認を完了してください。">
      {typeof token === "string" && token ? (
        <VerifyEmailForm token={token} />
      ) : (
        <FormMessage state={{ ok: false, message: "リンクが正しくありません。メールに記載されたリンクをもう一度開いてください。" }} />
      )}
    </AuthShell>
  );
}

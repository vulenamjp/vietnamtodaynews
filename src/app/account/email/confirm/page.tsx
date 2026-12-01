import type { Metadata } from "next";

import { ConfirmEmailChangeForm } from "@/components/account/self-service-forms";
import { AuthShell } from "@/components/auth/auth-shell";
import { FormMessage } from "@/components/forms/form-parts";

export const metadata: Metadata = { title: "メールアドレス変更の確認", robots: { index: false } };

/** US-63: works from any browser, signed in or not; the token proves control of the new mailbox. */
export default async function ConfirmEmailChangePage({ searchParams }: PageProps<"/account/email/confirm">) {
  const { token } = await searchParams;
  return (
    <AuthShell title="メールアドレス変更の確認" description="下のボタンを押して、メールアドレスの変更を完了してください。">
      {typeof token === "string" && token ? (
        <ConfirmEmailChangeForm token={token} />
      ) : (
        <FormMessage state={{ ok: false, message: "リンクが正しくありません。メールに記載されたリンクをもう一度開いてください。" }} />
      )}
    </AuthShell>
  );
}

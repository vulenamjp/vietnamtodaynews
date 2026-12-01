import type { Metadata } from "next";

import { UnsubscribeDigestForm } from "@/components/account/self-service-forms";
import { AuthShell } from "@/components/auth/auth-shell";
import { FormMessage } from "@/components/forms/form-parts";

export const metadata: Metadata = { title: "ニュースレターの配信停止", robots: { index: false } };

/**
 * US-67: reached from the link in the digest. A button POST (not the GET
 * itself) unsubscribes, so mail scanners that open links change nothing.
 * Mail clients use the List-Unsubscribe-Post one-click endpoint instead.
 */
export default async function UnsubscribePage({ searchParams }: PageProps<"/digest/unsubscribe">) {
  const { u, s } = await searchParams;
  return (
    <AuthShell title="ニュースレターの配信停止" description="下のボタンを押すと、毎朝のニュースレターの配信を停止します。ログインは不要です。">
      {typeof u === "string" && typeof s === "string" && u && s ? (
        <UnsubscribeDigestForm u={u} s={s} />
      ) : (
        <FormMessage state={{ ok: false, message: "リンクが正しくありません。メールに記載されたリンクをもう一度開いてください。" }} />
      )}
    </AuthShell>
  );
}

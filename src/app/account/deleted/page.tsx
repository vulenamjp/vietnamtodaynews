import type { Metadata } from "next";
import Link from "next/link";

import { AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "退会手続き完了", robots: { index: false } };

export default function AccountDeletedPage() {
  return (
    <AuthShell title="退会手続きが完了しました" description="これまで Vietnam Today 電子版をご利用いただき、ありがとうございました。">
      <Button nativeButton={false} render={<Link href="/" />} className="h-auto py-gutter-sm font-label text-label-lg">
        トップページへ
      </Button>
    </AuthShell>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";
import { loginCopy } from "@/lib/news-data";
import { getCurrentActor, safeNextPath } from "@/server/request";

export const metadata: Metadata = {
  title: "電子版ログイン",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next } = await searchParams;
  const destination = safeNextPath(next);
  if ((await getCurrentActor()).kind === "user") redirect(destination);

  return (
    <AuthShell
      title={loginCopy.title}
      description={loginCopy.description}
      footer={
        <>
          <span className="font-body text-body-md text-on-surface-variant">{loginCopy.noAccount}</span>
          <Link href="/register" className="inline-flex min-h-11 items-center font-label lg:min-h-0 text-label-lg text-primary hover:underline">
            {loginCopy.register}
          </Link>
        </>
      }
    >
      <LoginForm next={destination} />
    </AuthShell>
  );
}

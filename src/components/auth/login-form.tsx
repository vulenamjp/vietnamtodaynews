"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Eye, EyeOff } from "lucide-react";

import { loginAction } from "@/app/actions/auth";
import { FormMessage, initialFormState, SubmitButton } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { loginCopy } from "@/lib/news-data";

/**
 * Email / password sign-in (US-01). `next` is the page to return to (AC-01.01);
 * the server validates it, so only same-site paths are honoured.
 */
export function LoginForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState(loginAction, initialFormState);
  const [showPassword, setShowPassword] = useState(false);

  return (
    <form action={action} className="flex flex-col gap-gutter-md" noValidate>
      <input type="hidden" name="next" value={next ?? "/"} />
      <FormMessage state={state} />

      <div className="flex flex-col gap-gutter-xs">
        <Label htmlFor="login-email" className="font-label text-label-lg text-foreground">
          メールアドレス
        </Label>
        <Input
          id="login-email"
          name="email"
          type="email"
          required
          autoComplete="email"
          defaultValue={state.values?.email}
          placeholder={loginCopy.emailPlaceholder}
          className="h-auto rounded-sm bg-surface-lowest px-gutter-md py-gutter-sm font-body text-body-md"
        />
      </div>

      <div className="flex flex-col gap-gutter-xs">
        <div className="flex items-center justify-between">
          <Label htmlFor="login-password" className="font-label text-label-lg text-foreground">
            パスワード
          </Label>
          <Link href="/forgot-password" className="inline-flex min-h-11 items-center font-label lg:min-h-0 text-label-md text-primary hover:underline">
            パスワードをお忘れの方
          </Link>
        </div>
        <div className="relative">
          <Input
            id="login-password"
            name="password"
            type={showPassword ? "text" : "password"}
            required
            autoComplete="current-password"
            className="h-auto rounded-sm bg-surface-lowest py-gutter-sm pr-11 pl-gutter-md font-body text-body-md"
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={showPassword ? "パスワードを隠す" : "パスワードを表示"}
            aria-pressed={showPassword}
            onClick={() => setShowPassword((value) => !value)}
            className="absolute inset-y-0 right-1 my-auto size-8 text-on-surface-variant hover:text-foreground"
          >
            {showPassword ? <EyeOff className="size-5" aria-hidden="true" /> : <Eye className="size-5" aria-hidden="true" />}
          </Button>
        </div>
      </div>

      <div className="flex items-center gap-gutter-sm">
        <Checkbox id="login-remember" name="remember" value="on" defaultChecked />
        <Label htmlFor="login-remember" className="font-body text-body-md font-normal text-on-surface-variant">
          {loginCopy.remember}
        </Label>
      </div>

      <SubmitButton pending={pending} className="w-full">
        {loginCopy.submit}
      </SubmitButton>
    </form>
  );
}

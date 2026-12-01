"use client";

import { CircleAlert, CircleCheck } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/** Mirrors `FormState` from `@/server/actions` (server-only module, so the type is restated here). */
export type FormState = {
  ok?: boolean;
  message?: string;
  fields?: Record<string, string>;
  values?: Record<string, string>;
};

export const initialFormState: FormState = {};

const inputClass = "h-auto rounded-sm bg-surface-lowest px-gutter-md py-gutter-sm font-body text-body-md";

type TextFieldProps = Omit<React.ComponentProps<"input">, "name"> & {
  name: string;
  label: string;
  error?: string;
  hint?: string;
};

/** Labelled input with an inline error, wired for screen readers. */
export function TextField({ name, label, error, hint, className, id, ...props }: TextFieldProps) {
  const fieldId = id ?? `field-${name}`;
  const describedBy = [error && `${fieldId}-error`, hint && `${fieldId}-hint`].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cn("flex flex-col gap-gutter-xs", className)}>
      <Label htmlFor={fieldId} className="font-label text-label-lg text-foreground">
        {label}
      </Label>
      <Input id={fieldId} name={name} aria-invalid={error ? true : undefined} aria-describedby={describedBy} className={inputClass} {...props} />
      {hint ? (
        <p id={`${fieldId}-hint`} className="font-body text-label-md text-on-surface-variant">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${fieldId}-error`} className="font-label text-label-md text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Success or error banner for a form result. */
export function FormMessage({ state, className }: { state: FormState; className?: string }) {
  if (!state.message) return null;
  const Icon = state.ok ? CircleCheck : CircleAlert;
  return (
    <Alert
      variant={state.ok ? "default" : "destructive"}
      role={state.ok ? "status" : "alert"}
      className={cn("rounded-sm", state.ok && "border-primary/30 bg-surface-low text-primary", className)}
    >
      <Icon aria-hidden="true" />
      <AlertDescription className={cn("font-body text-body-md", state.ok ? "text-primary" : "text-destructive")}>
        {state.message}
      </AlertDescription>
    </Alert>
  );
}

export function SubmitButton({
  pending,
  children,
  className,
  variant,
}: {
  pending: boolean;
  children: React.ReactNode;
  className?: string;
  variant?: React.ComponentProps<typeof Button>["variant"];
}) {
  return (
    <Button type="submit" variant={variant} disabled={pending} aria-busy={pending} className={cn("h-auto py-gutter-sm font-label text-label-lg", className)}>
      {pending ? "処理中…" : children}
    </Button>
  );
}

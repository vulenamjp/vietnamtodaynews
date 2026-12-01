import "server-only";

import { isAppError } from "@/server/errors";

/**
 * Shape every form-backed Server Action returns to `useActionState`.
 * Services throw `AppError`; this turns it into something a form can show.
 */
export type FormState = {
  ok?: boolean;
  message?: string;
  fields?: Record<string, string>;
  /** Echo of submitted values so the form keeps them after an error. */
  values?: Record<string, string>;
};

export function toFormState(error: unknown, values?: Record<string, string>): FormState {
  if (isAppError(error)) return { ok: false, message: error.message, fields: error.fields, values };
  console.error(error);
  return { ok: false, message: "エラーが発生しました。時間をおいて再度お試しください。", values };
}

export const field = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

import "server-only";

import type { AppConfig } from "@/server/config";

/**
 * Minimum password rule. The stories set no policy, so this is a plain
 * length check (PASSWORD_MIN_LENGTH, default 8) plus an upper bound that
 * keeps hashing cost predictable.
 */
export function passwordProblem(config: AppConfig, password: string): string | null {
  if (password.length < config.auth.passwordMinLength) {
    return `パスワードは${config.auth.passwordMinLength}文字以上で入力してください。`;
  }
  if (password.length > 128) return "パスワードは128文字以内で入力してください。";
  return null;
}

import "server-only";

/**
 * Typed service errors. Each maps to one HTTP status so Server Actions,
 * Route Handlers and tests agree on the outcome of a rejected call.
 */
export const errorStatus = {
  unauthenticated: 401,
  forbidden: 403,
  password_change_required: 403,
  not_found: 404,
  conflict: 409,
  validation: 400,
  rate_limited: 429,
} as const;

export type ErrorCode = keyof typeof errorStatus;

export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    /** Machine-readable reason, e.g. "last_system_admin", "email_not_verified". */
    readonly reason?: string,
    /** Per-field validation messages for forms. */
    readonly fields?: Record<string, string>
  ) {
    super(message);
    this.name = "AppError";
  }

  get status(): number {
    return errorStatus[this.code];
  }
}

export const isAppError = (error: unknown): error is AppError => error instanceof AppError;

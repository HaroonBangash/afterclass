/**
 * Structured error codes returned by the v1 API (TAD-001 §05). Clients branch
 * on `code`, never on message text.
 */
export const ERROR_CODES = [
  "VALIDATION",
  "UNAUTHENTICATED",
  "MFA_REQUIRED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  "POLICY_REVIEW",
  "PAYMENT_PENDING",
  "RATE_LIMITED",
  "INTERNAL",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export const ERROR_STATUS: Record<ErrorCode, number> = {
  VALIDATION: 422,
  UNAUTHENTICATED: 401,
  MFA_REQUIRED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  POLICY_REVIEW: 422,
  PAYMENT_PENDING: 409,
  RATE_LIMITED: 429,
  INTERNAL: 500,
};

export interface ApiErrorBody {
  error: {
    code: ErrorCode;
    message: string;
    /** Field-level problems for VALIDATION, keyed by field path. */
    fields?: Record<string, string>;
    /** Extra machine-readable context, e.g. screening flags for POLICY_REVIEW. */
    details?: unknown;
  };
}

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly fields?: Record<string, string>;
  readonly details?: unknown;

  constructor(code: ErrorCode, message: string, options?: { fields?: Record<string, string>; details?: unknown }) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = ERROR_STATUS[code];
    this.fields = options?.fields;
    this.details = options?.details;
  }

  toBody(): ApiErrorBody {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.fields ? { fields: this.fields } : {}),
        ...(this.details !== undefined ? { details: this.details } : {}),
      },
    };
  }
}

export const forbidden = (message = "You do not have access to this.") => new AppError("FORBIDDEN", message);
/**
 * Used for objects outside the caller's scope as well as genuinely missing
 * ones, so existence is never leaked across tenants (TAD-001 §03).
 */
export const notFound = (message = "We could not find that.") => new AppError("NOT_FOUND", message);
export const conflict = (message: string) => new AppError("CONFLICT", message);
export const invalid = (message: string, fields?: Record<string, string>) =>
  new AppError("VALIDATION", message, fields ? { fields } : undefined);

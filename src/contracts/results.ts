export type ErrorCode =
  | "INVALID_POLICY"
  | "INVALID_TIMESTAMP"
  | "UNSUPPORTED_VERSION"
  | "CALENDAR_PROFILE_MISMATCH"
  | "RESOURCE_LIMIT_EXCEEDED";

export type Diagnostic = {
  readonly code: ErrorCode;
  readonly field?: string;
  readonly limit?: number;
};

export type Result<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly errors: readonly Diagnostic[] };

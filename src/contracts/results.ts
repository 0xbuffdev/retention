export type ErrorCode =
  | "INVALID_EVENT"
  | "SCOPE_MISMATCH"
  | "EVENT_ID_CONFLICT"
  | "SEQUENCE_CONFLICT"
  | "INVALID_CORRECTION"
  | "MISSING_CORRECTION_TARGET"
  | "INVALID_POLICY"
  | "POLICY_MISMATCH"
  | "INVALID_RELATION"
  | "INVALID_TIMESTAMP"
  | "UNSUPPORTED_VERSION"
  | "REBUILD_REQUIRED"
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

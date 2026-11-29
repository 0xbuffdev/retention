import type { ErrorCode, Result } from "./contracts/results";

export function failure(code: ErrorCode, field?: string, limit?: number): Result<never> {
  return {
    ok: false,
    errors: [
      {
        code,
        ...(field === undefined ? {} : { field }),
        ...(limit === undefined ? {} : { limit }),
      },
    ],
  };
}

export function success<T>(value: T): Result<T> {
  return { ok: true, value };
}

import type { Result } from "../contracts/results";
import { MAX_INSTANT_MS } from "../contracts/time";
import { failure, success } from "../errors";

export const DAY_MS = 86_400_000;
export const MINUTE_MS = 60_000;
export { MAX_INSTANT_MS };

export function isInstant(value: unknown): value is number {
  return (
    typeof value === "number" && Number.isSafeInteger(value) && Math.abs(value) <= MAX_INSTANT_MS
  );
}

export function isDayInterval(days: unknown): days is number {
  return typeof days === "number" && Number.isSafeInteger(days) && days >= 1 && days <= 3650;
}

// Check the operands and the result before using it as an instant or local scalar.
export function checkedAdd(left: number, right: number): number | null {
  if (!isInstant(left) || !isInstant(right)) {
    return null;
  }
  const sum = left + right;
  return isInstant(sum) ? sum + 0 : null;
}

export function addElapsedDays(anchorMs: number, days: number): Result<number> {
  if (!isInstant(anchorMs)) {
    return failure("INVALID_TIMESTAMP", "atMs");
  }
  if (!isDayInterval(days)) {
    return failure("INVALID_POLICY", "intervalsDays");
  }
  const target = checkedAdd(anchorMs, days * DAY_MS);
  return target === null ? failure("INVALID_TIMESTAMP", "dueAtMs") : success(target);
}

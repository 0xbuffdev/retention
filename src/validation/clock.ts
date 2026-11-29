import type { Result } from "../contracts/results";
import { failure, success } from "../errors";
import { isInstant } from "../time/elapsed";

export function validateClock(nowMs: unknown): Result<number> {
  return isInstant(nowMs)
    ? success(nowMs + 0)
    : failure("INVALID_TIMESTAMP", "nowMs");
}

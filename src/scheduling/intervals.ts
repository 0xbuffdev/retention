import type { SchedulingPolicy } from "../contracts/policies";
import type { Result } from "../contracts/results";
import { addCalendarDays } from "../time/calendar";
import { addElapsedDays } from "../time/elapsed";

export function dueAfter(policy: SchedulingPolicy, anchorMs: number, days: number): Result<number> {
  return policy.dateArithmetic === "local_calendar_days"
    ? addCalendarDays(anchorMs, days, policy.calendarProfile)
    : addElapsedDays(anchorMs, days);
}

import type { CalendarProfile } from "../contracts/policies";
import type { Result } from "../contracts/results";
import { failure, success } from "../errors";
import { checkedAdd, DAY_MS, isDayInterval, isInstant, MINUTE_MS } from "./elapsed";

const MAX_OFFSET_MS = 1440 * MINUTE_MS;

// Check every segment boundary including the exclusive coverage end. The shape and ordering
// of the profile are checked by policy validation before this internal function is called.
export function hasValidCalendarArithmetic(profile: CalendarProfile): boolean {
  let start = profile.coverageStartMs;
  let offset = profile.initialOffsetMinutes;
  for (const transition of profile.transitions) {
    if (
      checkedAdd(start, offset * MINUTE_MS) === null ||
      checkedAdd(transition.atMs, offset * MINUTE_MS) === null
    ) {
      return false;
    }
    start = transition.atMs;
    offset = transition.offsetMinutes;
  }
  return (
    checkedAdd(start, offset * MINUTE_MS) !== null &&
    checkedAdd(profile.coverageEndMs, offset * MINUTE_MS) !== null
  );
}

function coversWindow(profile: CalendarProfile, localMs: number): boolean {
  const lower = checkedAdd(localMs, -MAX_OFFSET_MS);
  const upper = checkedAdd(localMs, MAX_OFFSET_MS);
  return (
    lower !== null &&
    upper !== null &&
    lower >= profile.coverageStartMs &&
    upper < profile.coverageEndMs
  );
}

function offsetAt(profile: CalendarProfile, instant: number): number {
  let offset = profile.initialOffsetMinutes;
  for (const transition of profile.transitions) {
    if (transition.atMs > instant) {
      break;
    }
    offset = transition.offsetMinutes;
  }
  return offset;
}

// Unix milliseconds on a fictitious UTC timeline are also Gregorian wall-time scalars.
// A civil day increments that scalar by exactly one day; no runtime date or timezone is used.
function earliestInstant(profile: CalendarProfile, localMs: number): number | null {
  let start = profile.coverageStartMs;
  let offset = profile.initialOffsetMinutes;
  for (const transition of profile.transitions) {
    const candidate = checkedAdd(localMs, -offset * MINUTE_MS);
    if (candidate !== null && candidate >= start && candidate < transition.atMs) {
      return candidate;
    }
    start = transition.atMs;
    offset = transition.offsetMinutes;
  }
  const candidate = checkedAdd(localMs, -offset * MINUTE_MS);
  return candidate !== null && candidate >= start && candidate < profile.coverageEndMs
    ? candidate
    : null;
}

function gapShift(profile: CalendarProfile, localMs: number): number | null {
  let prior = profile.initialOffsetMinutes;
  let shift: number | null = null;
  for (const transition of profile.transitions) {
    const next = transition.offsetMinutes;
    if (next > prior) {
      const start = checkedAdd(transition.atMs, prior * MINUTE_MS);
      const end = checkedAdd(transition.atMs, next * MINUTE_MS);
      if (start === null || end === null) {
        return null;
      }
      if (localMs >= start && localMs < end) {
        if (shift !== null) {
          return null;
        }
        shift = (next - prior) * MINUTE_MS;
      }
    }
    prior = next;
  }
  return shift;
}

// Internal arithmetic on a validated calendar profile. A fold selects the earliest segment;
// a gap is shifted once by its actual offset jump, then resolved by the same segment rule.
export function addCalendarDays(
  anchorMs: number,
  days: number,
  profile: CalendarProfile,
): Result<number> {
  if (!isInstant(anchorMs)) {
    return failure("INVALID_TIMESTAMP", "atMs");
  }
  if (!isDayInterval(days)) {
    return failure("INVALID_POLICY", "intervalsDays");
  }
  if (anchorMs < profile.coverageStartMs || anchorMs >= profile.coverageEndMs) {
    return failure("CALENDAR_PROFILE_MISMATCH", "calendarProfile");
  }
  const local = checkedAdd(anchorMs, offsetAt(profile, anchorMs) * MINUTE_MS);
  const target = local === null ? null : checkedAdd(local, days * DAY_MS);
  if (target === null) {
    return failure("INVALID_TIMESTAMP", "dueAtMs");
  }
  if (checkedAdd(target, -MAX_OFFSET_MS) === null || checkedAdd(target, MAX_OFFSET_MS) === null) {
    return failure("INVALID_TIMESTAMP", "dueAtMs");
  }
  if (!coversWindow(profile, target)) {
    return failure("CALENDAR_PROFILE_MISMATCH", "calendarProfile");
  }
  const direct = earliestInstant(profile, target);
  if (direct !== null) {
    return success(direct);
  }
  const shift = gapShift(profile, target);
  if (shift === null) {
    return failure("CALENDAR_PROFILE_MISMATCH", "calendarProfile");
  }
  const shifted = checkedAdd(target, shift);
  if (
    shifted === null ||
    checkedAdd(shifted, -MAX_OFFSET_MS) === null ||
    checkedAdd(shifted, MAX_OFFSET_MS) === null
  ) {
    return failure("INVALID_TIMESTAMP", "dueAtMs");
  }
  if (!coversWindow(profile, shifted)) {
    return failure("CALENDAR_PROFILE_MISMATCH", "calendarProfile");
  }
  const resolved = earliestInstant(profile, shifted);
  return resolved === null
    ? failure("CALENDAR_PROFILE_MISMATCH", "calendarProfile")
    : success(resolved);
}

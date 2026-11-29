import { describe, expect, it } from "vitest";
import { policyIdentity } from "../../src/events/identity";
import { validatePolicy } from "../../src/index";
import { addCalendarDays } from "../../src/time/calendar";
import { addElapsedDays, DAY_MS, MAX_INSTANT_MS } from "../../src/time/elapsed";
import { calendarProfile, localPolicy } from "../fixtures/policy";

describe("elapsed arithmetic", () => {
  it("uses exactly 86400000 milliseconds per day and accepts alternate intervals", () => {
    expect(addElapsedDays(0, 1)).toEqual({ ok: true, value: 86_400_000 });
    expect(addElapsedDays(0, 3)).toEqual({ ok: true, value: 259_200_000 });
    expect(addElapsedDays(-DAY_MS, 1)).toEqual({ ok: true, value: 0 });
    expect(addElapsedDays(MAX_INSTANT_MS - DAY_MS, 1)).toEqual({ ok: true, value: MAX_INSTANT_MS });
  });

  it.each([1, 3650])("accepts day interval boundary %i", (days) => {
    expect(addElapsedDays(0, days)).toEqual({ ok: true, value: days * DAY_MS });
  });

  it("rejects invalid instants, fractional days and overflow", () => {
    expect(addElapsedDays(MAX_INSTANT_MS, 1).ok).toBe(false);
    expect(addElapsedDays(-MAX_INSTANT_MS - 1, 1).ok).toBe(false);
    expect(addElapsedDays(0.5, 1).ok).toBe(false);
    expect(addElapsedDays(0, 1.5).ok).toBe(false);
    expect(addElapsedDays(0, 0).ok).toBe(false);
    expect(addElapsedDays(0, 3651).ok).toBe(false);
  });
});

describe("explicit calendar arithmetic", () => {
  const profile = calendarProfile();

  it.each([1, 3650])("uses the same day interval boundary %i", (days) => {
    const fixed = {
      ...profile,
      coverageStartMs: -DAY_MS,
      coverageEndMs: 3652 * DAY_MS,
      initialOffsetMinutes: 0,
      transitions: [],
    };
    expect(addCalendarDays(0, days, fixed)).toEqual({ ok: true, value: days * DAY_MS });
    expect(addCalendarDays(0, 0, fixed).ok).toBe(false);
    expect(addCalendarDays(0, 3651, fixed).ok).toBe(false);
  });

  it("preserves local time across leap day and offset changes", () => {
    expect(addCalendarDays(Date.UTC(2024, 1, 28, 17), 1, profile)).toEqual({
      ok: true,
      value: Date.UTC(2024, 1, 29, 17),
    });
    expect(addCalendarDays(Date.UTC(2024, 2, 9, 17), 1, profile)).toEqual({
      ok: true,
      value: Date.UTC(2024, 2, 10, 16),
    });
    expect(addCalendarDays(Date.UTC(2024, 10, 2, 16), 1, profile)).toEqual({
      ok: true,
      value: Date.UTC(2024, 10, 3, 17),
    });
  });

  it("shifts a gap by its duration and chooses the earliest instant in a fold", () => {
    expect(addCalendarDays(Date.UTC(2024, 2, 9, 7, 30), 1, profile)).toEqual({
      ok: true,
      value: Date.UTC(2024, 2, 10, 7, 30),
    });
    expect(addCalendarDays(Date.UTC(2024, 10, 2, 5, 30), 1, profile)).toEqual({
      ok: true,
      value: Date.UTC(2024, 10, 3, 5, 30),
    });
  });

  it("rejects ambiguous overlapping gaps without inventing a wall-time resolution", () => {
    const overlapping = {
      ...profile,
      initialOffsetMinutes: 0,
      transitions: [
        { atMs: Date.UTC(2024, 5, 1, 0), offsetMinutes: 120 },
        { atMs: Date.UTC(2024, 5, 1, 0, 30), offsetMinutes: 0 },
        { atMs: Date.UTC(2024, 5, 1, 1), offsetMinutes: 120 },
      ],
    };
    expect(validatePolicy(localPolicy(overlapping)).ok).toBe(true);
    expect(addCalendarDays(Date.UTC(2024, 4, 31, 1, 30), 1, overlapping)).toEqual({
      ok: false,
      errors: [{ code: "CALENDAR_PROFILE_MISMATCH", field: "calendarProfile" }],
    });
  });

  it("rejects source or possible target coverage failures", () => {
    expect(addCalendarDays(profile.coverageStartMs - 1, 1, profile).ok).toBe(false);
    expect(addCalendarDays(Date.UTC(2024, 11, 30, 18), 1, profile)).toEqual({
      ok: false,
      errors: [{ code: "CALENDAR_PROFILE_MISMATCH", field: "calendarProfile" }],
    });
  });

  it("changes identity when rules change under the same labels", () => {
    const first = validatePolicy(localPolicy());
    const changed = validatePolicy(localPolicy({ ...profile, initialOffsetMinutes: -301 }));
    if (!first.ok || !changed.ok) {
      throw new Error("fixtures must validate");
    }
    expect(policyIdentity(first.value)).not.toBe(policyIdentity(changed.value));
  });

  it("rejects offset arithmetic overflowing the supported domain", () => {
    expect(
      validatePolicy(
        localPolicy({
          ...profile,
          coverageEndMs: MAX_INSTANT_MS,
          initialOffsetMinutes: 1,
          transitions: [],
        }),
      ).ok,
    ).toBe(false);
  });
});

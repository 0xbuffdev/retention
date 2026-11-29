import type { CalendarProfile } from "../../src/index";

export function elapsedPolicy() {
  return {
    schemaVersion: 1,
    algorithmVersion: "1",
    policyId: "practice",
    policyVersion: "v1",
    scheduling: {
      intervalsDays: [3, 1, 7],
      retryDays: 1,
      maintenanceDays: 30,
      supportAfterMisses: 2,
      longProbeAction: "support",
      dateArithmetic: "elapsed_milliseconds",
    },
  };
}

// Synthetic UTC transition vectors for an offset of -5h changing to -4h and back.
export function calendarProfile(): CalendarProfile {
  return {
    zoneId: "Example/Zone",
    rulesVersion: "v1",
    coverageStartMs: Date.UTC(2024, 0, 1),
    coverageEndMs: Date.UTC(2025, 0, 1),
    initialOffsetMinutes: -300,
    transitions: [
      { atMs: Date.UTC(2024, 2, 10, 7), offsetMinutes: -240 },
      { atMs: Date.UTC(2024, 10, 3, 6), offsetMinutes: -300 },
    ],
  };
}

export function localPolicy(profile = calendarProfile()) {
  const policy = elapsedPolicy();
  return {
    ...policy,
    scheduling: {
      ...policy.scheduling,
      dateArithmetic: "local_calendar_days",
      calendarProfile: profile,
    },
  };
}

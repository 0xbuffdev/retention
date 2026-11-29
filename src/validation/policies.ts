import type {
  CalendarProfile,
  CalendarTransition,
  EligibilityPolicy,
  Policy,
  PriorityWeights,
  SchedulingPolicy,
} from "../contracts/policies";
import type { Result } from "../contracts/results";
import { failure, success } from "../errors";
import { hasValidCalendarArithmetic } from "../time/calendar";
import { isDayInterval, isInstant } from "../time/elapsed";
import { array, arrayLength, identifier, integer, LIMITS, label, record } from "./limits";

function invalid(field: string): Result<never> {
  return failure("INVALID_POLICY", field);
}

function calendar(value: unknown): Result<CalendarProfile> {
  const fields = record(value, [
    "zoneId",
    "rulesVersion",
    "coverageStartMs",
    "coverageEndMs",
    "initialOffsetMinutes",
    "transitions",
  ]);
  if (!fields) {
    return invalid("calendarProfile");
  }
  const { zoneId, rulesVersion, coverageStartMs, coverageEndMs, initialOffsetMinutes } = fields;
  if (!label(zoneId) || !identifier(rulesVersion)) {
    return invalid("calendarProfile");
  }
  if (!isInstant(coverageStartMs) || !isInstant(coverageEndMs)) {
    return failure("INVALID_TIMESTAMP", "calendarProfile");
  }
  if (coverageStartMs >= coverageEndMs || !integer(initialOffsetMinutes, -1440, 1440)) {
    return invalid("calendarProfile");
  }
  const length = arrayLength(fields.transitions);
  if (length !== null && length > LIMITS.calendarTransitions) {
    return failure("RESOURCE_LIMIT_EXCEEDED", "transitions", LIMITS.calendarTransitions);
  }
  const entries = array(fields.transitions, LIMITS.calendarTransitions);
  if (!entries) {
    return invalid("transitions");
  }
  const transitions: CalendarTransition[] = [];
  let prior = coverageStartMs;
  for (const entry of entries) {
    const transition = record(entry, ["atMs", "offsetMinutes"]);
    if (!transition) {
      return invalid("transitions");
    }
    const { atMs, offsetMinutes } = transition;
    if (!isInstant(atMs)) {
      return failure("INVALID_TIMESTAMP", "atMs");
    }
    if (atMs <= prior || atMs >= coverageEndMs || !integer(offsetMinutes, -1440, 1440)) {
      return invalid("transitions");
    }
    transitions.push(Object.freeze({ atMs: atMs + 0, offsetMinutes: offsetMinutes + 0 }));
    prior = atMs;
  }
  const profile: CalendarProfile = Object.freeze({
    zoneId,
    rulesVersion,
    coverageStartMs: coverageStartMs + 0,
    coverageEndMs: coverageEndMs + 0,
    initialOffsetMinutes: initialOffsetMinutes + 0,
    transitions: Object.freeze(transitions),
  });
  return hasValidCalendarArithmetic(profile)
    ? success(profile)
    : failure("INVALID_TIMESTAMP", "calendarProfile");
}

function scheduling(value: unknown): Result<SchedulingPolicy> {
  const fields = record(
    value,
    [
      "intervalsDays",
      "retryDays",
      "maintenanceDays",
      "supportAfterMisses",
      "longProbeAction",
      "dateArithmetic",
    ],
    ["calendarProfile"],
  );
  if (!fields) {
    return invalid("scheduling");
  }
  const entries = array(fields.intervalsDays, LIMITS.intervals);
  if (!entries || entries.length === 0) {
    return invalid("intervalsDays");
  }
  const intervalsDays: number[] = [];
  for (const entry of entries) {
    if (!isDayInterval(entry)) {
      return invalid("intervalsDays");
    }
    intervalsDays.push(entry);
  }
  const { retryDays, maintenanceDays, supportAfterMisses, longProbeAction, dateArithmetic } =
    fields;
  if (!isDayInterval(retryDays)) {
    return invalid("retryDays");
  }
  if (!isDayInterval(maintenanceDays)) {
    return invalid("maintenanceDays");
  }
  if (!integer(supportAfterMisses, 1, LIMITS.misses)) {
    return invalid("supportAfterMisses");
  }
  if (
    longProbeAction !== "restart" &&
    longProbeAction !== "support" &&
    longProbeAction !== "keep"
  ) {
    return invalid("longProbeAction");
  }
  const common = {
    intervalsDays: Object.freeze(intervalsDays),
    retryDays,
    maintenanceDays,
    supportAfterMisses,
    longProbeAction,
  } as const;
  if (dateArithmetic === "elapsed_milliseconds") {
    return Object.hasOwn(fields, "calendarProfile")
      ? invalid("calendarProfile")
      : success(Object.freeze({ ...common, dateArithmetic }));
  }
  if (dateArithmetic !== "local_calendar_days" || !Object.hasOwn(fields, "calendarProfile")) {
    return invalid("dateArithmetic");
  }
  const result = calendar(fields.calendarProfile);
  return result.ok
    ? success(Object.freeze({ ...common, dateArithmetic, calendarProfile: result.value }))
    : result;
}

function eligibility(value: unknown): Result<EligibilityPolicy> {
  const fields = record(value, [
    "eligibilityPolicyVersion",
    "minSuccesses",
    "minSessions",
    "minSpanMs",
    "requireFresh",
    "maxHints",
    "minLadder",
    "onFailure",
    "onNonqualifying",
  ]);
  if (!fields) {
    return invalid("eligibility");
  }
  const {
    eligibilityPolicyVersion,
    minSuccesses,
    minSessions,
    minSpanMs,
    requireFresh,
    maxHints,
    minLadder,
    onFailure,
    onNonqualifying,
  } = fields;
  if (!identifier(eligibilityPolicyVersion)) {
    return invalid("eligibilityPolicyVersion");
  }
  if (!integer(minSuccesses, 1, 1000)) {
    return invalid("minSuccesses");
  }
  if (!integer(minSessions, 1, minSuccesses)) {
    return invalid("minSessions");
  }
  if (!integer(minSpanMs, 0, Number.MAX_SAFE_INTEGER)) {
    return invalid("minSpanMs");
  }
  if (typeof requireFresh !== "boolean") {
    return invalid("requireFresh");
  }
  if (!integer(maxHints, 0, LIMITS.weight)) {
    return invalid("maxHints");
  }
  if (!integer(minLadder, 0, LIMITS.weight)) {
    return invalid("minLadder");
  }
  if (onFailure !== "reset" && onFailure !== "ignore") {
    return invalid("onFailure");
  }
  if (onNonqualifying !== "reset" && onNonqualifying !== "ignore") {
    return invalid("onNonqualifying");
  }
  return success(
    Object.freeze({
      eligibilityPolicyVersion,
      minSuccesses,
      minSessions,
      minSpanMs: minSpanMs + 0,
      requireFresh,
      maxHints: maxHints + 0,
      minLadder: minLadder + 0,
      onFailure,
      onNonqualifying,
    }),
  );
}

function priority(value: unknown): Result<PriorityWeights> {
  const fields = record(value, ["overdue", "support", "relation", "stage"]);
  if (!fields) {
    return invalid("priority");
  }
  const { overdue, support, relation, stage } = fields;
  if (
    !integer(overdue, 0, LIMITS.weight) ||
    !integer(support, 0, LIMITS.weight) ||
    !integer(relation, 0, LIMITS.weight) ||
    !integer(stage, 0, LIMITS.weight)
  ) {
    return invalid("priority");
  }
  return success(
    Object.freeze({
      overdue: overdue + 0,
      support: support + 0,
      relation: relation + 0,
      stage: stage + 0,
    }),
  );
}

// Closed schemas bound value traversal. Interval and transition lengths are checked before
// reading entries; admitted strings fit the aggregate JSON limit. JavaScript key enumeration
// can still cost more for malformed preconstructed objects (see the integration boundary).
export function validatePolicy(input: unknown): Result<Policy> {
  const fields = record(
    input,
    ["schemaVersion", "algorithmVersion", "policyId", "policyVersion", "scheduling"],
    ["eligibility", "priority"],
  );
  if (!fields) {
    return invalid("policy");
  }
  if (fields.schemaVersion !== 1 || fields.algorithmVersion !== "1") {
    return failure("UNSUPPORTED_VERSION", "policy");
  }
  const { policyId, policyVersion } = fields;
  if (!identifier(policyId) || !identifier(policyVersion)) {
    return invalid("policy");
  }
  const schedule = scheduling(fields.scheduling);
  if (!schedule.ok) {
    return schedule;
  }
  const base = {
    schemaVersion: 1,
    algorithmVersion: "1",
    policyId,
    policyVersion,
    scheduling: schedule.value,
  } as const;
  let normalized: Policy = base;
  if (Object.hasOwn(fields, "eligibility")) {
    const candidate = eligibility(fields.eligibility);
    if (!candidate.ok) {
      return candidate;
    }
    normalized = { ...normalized, eligibility: candidate.value };
  }
  if (Object.hasOwn(fields, "priority")) {
    const weights = priority(fields.priority);
    if (!weights.ok) {
      return weights;
    }
    normalized = { ...normalized, priority: weights.value };
  }
  return success(Object.freeze(normalized));
}

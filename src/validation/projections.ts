import type {
  CandidateProjection,
  ConceptProjection,
  ProjectionIdentity,
  ReasonCode,
  ReviewReason,
  ReviewResult,
} from "../contracts/projections";
import type { Result } from "../contracts/results";
import { failure, success } from "../errors";
import { isInstant, MAX_INSTANT_MS } from "../time/elapsed";
import { array, arrayLength, identifier, integer, LIMITS, record } from "./limits";
import type { StringBudget } from "./string-budget";

const maxReasons = LIMITS.distinctEvents * 5;
// Derived canonical strings are not individual input labels. Allow worst-case JSON escaping,
// fixed record keys and numeric fields, including all bounded calendar transitions and events.
const maxPolicyIdentity = LIMITS.calendarTransitions * 128 + 4096;
const maxWatermark = LIMITS.aggregateStringLength * 6 + LIMITS.distinctEvents * 1024 + 2;

function invalid(field: string): Result<never> {
  return failure("INVALID_EVENT", field);
}

function derivedString(value: unknown, max: number, start: string, end: string): value is string {
  return (
    typeof value === "string" &&
    value.length <= max &&
    value.startsWith(start) &&
    value.endsWith(end)
  );
}

// Identity strings are bounded opaque encodings here, not trusted proof of the underlying
// history or policy. Advance verifies exact content by reconstruction.
export function validateProjectionIdentity(input: unknown): Result<ProjectionIdentity> {
  const fields = record(input, [
    "schemaVersion",
    "algorithmVersion",
    "scopeId",
    "policyIdentity",
    "evaluatedAtMs",
    "watermark",
  ]);
  if (!fields) {
    return invalid("identity");
  }
  const { schemaVersion, algorithmVersion, scopeId, policyIdentity, evaluatedAtMs, watermark } =
    fields;
  if (schemaVersion !== 1 || algorithmVersion !== "1") {
    return failure("UNSUPPORTED_VERSION", "identity");
  }
  if (!identifier(scopeId)) {
    return invalid("scopeId");
  }
  if (!isInstant(evaluatedAtMs)) {
    return failure("INVALID_TIMESTAMP", "evaluatedAtMs");
  }
  if (!derivedString(policyIdentity, maxPolicyIdentity, '{"algorithmVersion":"1",', "}")) {
    return invalid("policyIdentity");
  }
  if (!derivedString(watermark, maxWatermark, "[", "]")) {
    return invalid("watermark");
  }
  return success(
    Object.freeze({
      schemaVersion,
      algorithmVersion,
      scopeId,
      policyIdentity,
      evaluatedAtMs: evaluatedAtMs + 0,
      watermark,
    }),
  );
}

// Only fixed codes and their documented numeric arguments can leave the explanation boundary.
function reasonBound(code: unknown): number | null | undefined {
  switch (code) {
    case "FIRST_PASS":
    case "EARLY_PASS":
    case "DUE_PASS":
      return 63;
    case "MISS":
    case "SUPPORT_THRESHOLD":
    case "QUALIFYING_SUCCESS":
      return 10_000;
    case "RESTART":
    case "FORCED_SUPPORT":
    case "DELAYED_PROBE":
    case "MAINTENANCE":
    case "NO_OBSERVATION":
    case "CREDIT_CORRECTION":
    case "CREDIT_REVOCATION":
    case "EVENT_DELETION":
    case "SCOPE_DELETION":
    case "CANDIDATE_RESET":
    case "CANDIDATE_IGNORE":
      return null;
    default:
      return undefined;
  }
}

function readReasons(
  input: unknown,
  remaining: number,
  budget?: StringBudget,
): Result<readonly ReviewReason[]> {
  const length = arrayLength(input);
  if (length !== null && length > remaining) {
    return failure("RESOURCE_LIMIT_EXCEEDED", "reasons", maxReasons);
  }
  const entries = array(input, remaining);
  if (!entries) {
    return invalid("reasons");
  }
  const reasons: ReviewReason[] = [];
  for (const entry of entries) {
    const fields = record(entry, ["code"], ["value"]);
    if (!fields) {
      return invalid("reasons");
    }
    const bound = reasonBound(fields.code);
    if (bound === undefined) {
      return invalid("code");
    }
    const code = fields.code as ReasonCode;
    if (budget && !budget.consume(code)) {
      return failure("RESOURCE_LIMIT_EXCEEDED", "review", LIMITS.aggregateStringLength);
    }
    if (bound === null) {
      if (Object.hasOwn(fields, "value")) {
        return invalid("value");
      }
      reasons.push(Object.freeze({ code }));
    } else {
      if (!integer(fields.value, 0, bound)) {
        return invalid("value");
      }
      reasons.push(Object.freeze({ code, value: fields.value + 0 }));
    }
  }
  return success(Object.freeze(reasons));
}

function readIds(
  input: unknown,
  field: "appliedEventIds" | "controlEventIds",
  budget?: StringBudget,
): Result<readonly string[]> {
  const length = arrayLength(input);
  if (length !== null && length > LIMITS.distinctEvents) {
    return failure("RESOURCE_LIMIT_EXCEEDED", field, LIMITS.distinctEvents);
  }
  const entries = array(input, LIMITS.distinctEvents);
  if (!entries) {
    return invalid(field);
  }
  const ids = new Set<string>();
  for (const entry of entries) {
    if (!identifier(entry) || ids.has(entry)) {
      return invalid(field);
    }
    if (budget && !budget.consume(entry)) {
      return failure("RESOURCE_LIMIT_EXCEEDED", "review", LIMITS.aggregateStringLength);
    }
    ids.add(entry);
  }
  return success(Object.freeze([...ids]));
}

function count(value: unknown): value is number {
  return integer(value, 0, LIMITS.distinctEvents);
}

function nullableInstant(value: unknown): value is number | null {
  return value === null || isInstant(value);
}

function readCandidate(
  input: unknown,
  evaluatedAtMs: number,
  remaining: number,
  budget?: StringBudget,
): Result<CandidateProjection> {
  const fields = record(input, [
    "readiness",
    "qualifyingSuccesses",
    "distinctSessions",
    "firstQualifyingAtMs",
    "lastQualifyingAtMs",
    "qualifyingSpanMs",
    "reasons",
  ]);
  if (!fields) {
    return invalid("candidate");
  }
  const {
    readiness,
    qualifyingSuccesses,
    distinctSessions,
    firstQualifyingAtMs,
    lastQualifyingAtMs,
    qualifyingSpanMs,
  } = fields;
  if (readiness !== "unknown" && readiness !== "developing" && readiness !== "candidate_ready") {
    return invalid("readiness");
  }
  if (
    !count(qualifyingSuccesses) ||
    !count(distinctSessions) ||
    distinctSessions > qualifyingSuccesses
  ) {
    return invalid("qualifyingSuccesses");
  }
  if (
    !nullableInstant(firstQualifyingAtMs) ||
    !nullableInstant(lastQualifyingAtMs) ||
    (lastQualifyingAtMs !== null && lastQualifyingAtMs > evaluatedAtMs)
  ) {
    return failure("INVALID_TIMESTAMP", "qualifyingAtMs");
  }
  if (!integer(qualifyingSpanMs, 0, MAX_INSTANT_MS)) {
    return invalid("qualifyingSpanMs");
  }
  if (qualifyingSuccesses === 0) {
    if (
      distinctSessions !== 0 ||
      firstQualifyingAtMs !== null ||
      lastQualifyingAtMs !== null ||
      qualifyingSpanMs !== 0 ||
      readiness === "candidate_ready"
    ) {
      return invalid("candidate");
    }
  } else if (
    readiness === "unknown" ||
    distinctSessions === 0 ||
    firstQualifyingAtMs === null ||
    lastQualifyingAtMs === null ||
    lastQualifyingAtMs - firstQualifyingAtMs !== qualifyingSpanMs
  ) {
    return invalid("candidate");
  }
  if (budget && !budget.consume(readiness)) {
    return failure("RESOURCE_LIMIT_EXCEEDED", "review", LIMITS.aggregateStringLength);
  }
  const reasons = readReasons(fields.reasons, remaining, budget);
  if (!reasons.ok) {
    return reasons;
  }
  return success(
    Object.freeze({
      readiness,
      qualifyingSuccesses: qualifyingSuccesses + 0,
      distinctSessions: distinctSessions + 0,
      firstQualifyingAtMs,
      lastQualifyingAtMs,
      qualifyingSpanMs: qualifyingSpanMs + 0,
      reasons: reasons.value,
    }),
  );
}

function readConcept(
  input: unknown,
  evaluatedAtMs: number,
  remaining: number,
  budget?: StringBudget,
): Result<ConceptProjection> {
  const fields = record(
    input,
    [
      "conceptId",
      "scheduleState",
      "stageIndex",
      "dueAtMs",
      "lastSeenAtMs",
      "consecutiveMisses",
      "advisorySuccesses",
      "needsSupport",
      "recommendationKind",
      "readiness",
      "reasons",
    ],
    ["candidate"],
  );
  if (!fields) {
    return invalid("concepts");
  }
  const {
    conceptId,
    scheduleState,
    stageIndex,
    dueAtMs,
    lastSeenAtMs,
    consecutiveMisses,
    advisorySuccesses,
    needsSupport,
    recommendationKind,
    readiness,
  } = fields;
  if (!identifier(conceptId)) {
    return invalid("conceptId");
  }
  if (
    scheduleState !== "unobserved" &&
    scheduleState !== "learning" &&
    scheduleState !== "reviewing" &&
    scheduleState !== "review_ready"
  ) {
    return invalid("scheduleState");
  }
  if (stageIndex !== null && !integer(stageIndex, 0, LIMITS.intervals - 1)) {
    return invalid("stageIndex");
  }
  if (!nullableInstant(dueAtMs)) {
    return failure("INVALID_TIMESTAMP", "dueAtMs");
  }
  if (!nullableInstant(lastSeenAtMs) || (lastSeenAtMs !== null && lastSeenAtMs > evaluatedAtMs)) {
    return failure("INVALID_TIMESTAMP", "lastSeenAtMs");
  }
  if (
    !count(consecutiveMisses) ||
    !count(advisorySuccesses) ||
    consecutiveMisses + advisorySuccesses > LIMITS.distinctEvents
  ) {
    return invalid("advisorySuccesses");
  }
  if (typeof needsSupport !== "boolean") {
    return invalid("needsSupport");
  }
  if (
    recommendationKind !== "ordinary" &&
    recommendationKind !== "delayed_retrieval" &&
    recommendationKind !== "transfer" &&
    recommendationKind !== "support"
  ) {
    return invalid("recommendationKind");
  }
  if (readiness !== "unknown" && readiness !== "developing" && readiness !== "review_ready") {
    return invalid("readiness");
  }
  if (
    (scheduleState === "reviewing" || scheduleState === "review_ready") !== (stageIndex !== null) ||
    (scheduleState === "unobserved") !== (lastSeenAtMs === null) ||
    (scheduleState === "review_ready") !== (readiness === "review_ready") ||
    (recommendationKind === "support") !== needsSupport ||
    (stageIndex !== null && dueAtMs === null) ||
    (dueAtMs !== null && lastSeenAtMs === null)
  ) {
    return invalid("concepts");
  }
  if (budget && !budget.consume(conceptId, scheduleState, recommendationKind, readiness)) {
    return failure("RESOURCE_LIMIT_EXCEEDED", "review", LIMITS.aggregateStringLength);
  }
  const reasons = readReasons(fields.reasons, remaining, budget);
  if (!reasons.ok) {
    return reasons;
  }
  const base: ConceptProjection = {
    conceptId,
    scheduleState,
    stageIndex,
    dueAtMs,
    lastSeenAtMs,
    consecutiveMisses: consecutiveMisses + 0,
    advisorySuccesses: advisorySuccesses + 0,
    needsSupport,
    recommendationKind,
    readiness,
    reasons: reasons.value,
  };
  if (!Object.hasOwn(fields, "candidate")) {
    return success(Object.freeze(base));
  }
  const candidate = readCandidate(
    fields.candidate,
    evaluatedAtMs,
    remaining - reasons.value.length,
    budget,
  );
  return candidate.ok ? success(Object.freeze({ ...base, candidate: candidate.value })) : candidate;
}

/** Validate closed result shapes and bounded derived values, not evidence or replay correctness. */
export function validateReviewResult(
  input: unknown,
  allowUnorderedConcepts = false,
  budget?: StringBudget,
): Result<ReviewResult> {
  const fields = record(input, [
    "identity",
    "concepts",
    "appliedEventIds",
    "controlEventIds",
    "lifecycleReasons",
  ]);
  if (!fields) {
    return invalid("review");
  }
  const identity = validateProjectionIdentity(fields.identity);
  if (!identity.ok) {
    return identity;
  }
  if (budget && !budget.consume(identity.value.algorithmVersion, identity.value.scopeId)) {
    return failure("RESOURCE_LIMIT_EXCEEDED", "review", LIMITS.aggregateStringLength);
  }
  const applied = readIds(fields.appliedEventIds, "appliedEventIds", budget);
  if (!applied.ok) {
    return applied;
  }
  const controls = readIds(fields.controlEventIds, "controlEventIds", budget);
  if (!controls.ok) {
    return controls;
  }
  // An active correction ID occurs in both lists, so bound the union, not their sum.
  if (new Set([...applied.value, ...controls.value]).size > LIMITS.distinctEvents) {
    return failure("RESOURCE_LIMIT_EXCEEDED", "events", LIMITS.distinctEvents);
  }
  const length = arrayLength(fields.concepts);
  if (length !== null && length > LIMITS.concepts) {
    return failure("RESOURCE_LIMIT_EXCEEDED", "concepts", LIMITS.concepts);
  }
  const entries = array(fields.concepts, LIMITS.concepts);
  if (!entries) {
    return invalid("concepts");
  }
  const lifecycle = readReasons(fields.lifecycleReasons, maxReasons, budget);
  if (!lifecycle.ok) {
    return lifecycle;
  }
  let remaining = maxReasons - lifecycle.value.length;
  const concepts: ConceptProjection[] = [];
  let previousId: string | null = null;
  const seen = new Set<string>();
  for (const entry of entries) {
    const result = readConcept(entry, identity.value.evaluatedAtMs, remaining, budget);
    if (!result.ok) {
      return result;
    }
    const concept = result.value;
    if (
      seen.has(concept.conceptId) ||
      (!allowUnorderedConcepts && previousId !== null && concept.conceptId <= previousId)
    ) {
      return invalid("conceptId");
    }
    seen.add(concept.conceptId);
    previousId = concept.conceptId;
    remaining -= concept.reasons.length + (concept.candidate?.reasons.length ?? 0);
    concepts.push(concept);
  }
  return success(
    Object.freeze({
      identity: identity.value,
      concepts: Object.freeze(concepts),
      appliedEventIds: applied.value,
      controlEventIds: controls.value,
      lifecycleReasons: lifecycle.value,
    }),
  );
}

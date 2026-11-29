import type { CreditedEvidence, ReviewEvent } from "../contracts/events";
import type { Result } from "../contracts/results";
import { failure, success } from "../errors";
import { eventIdentity } from "../events/identity";
import { isInstant } from "../time/elapsed";
import { array, arrayLength, identifier, integer, LIMITS, label, record } from "./limits";
import { StringBudget } from "./string-budget";

const envelope = ["schemaVersion", "scopeId", "eventId", "sequence", "atMs", "kind"];
const concept = [...envelope, "conceptId"];
const evidence = ["sessionId", "outcome", "fresh", "hints", "ladder", "eligibilityPolicyVersion"];
const maxInteger = Number.MAX_SAFE_INTEGER;

function invalid(field: string): Result<never> {
  return failure("INVALID_EVENT", field);
}

function credited(fields: Record<string, unknown>): Result<CreditedEvidence> {
  const { sessionId, outcome, fresh, hints, ladder, eligibilityPolicyVersion } = fields;
  if (!identifier(sessionId)) {
    return invalid("sessionId");
  }
  if (!identifier(eligibilityPolicyVersion)) {
    return invalid("eligibilityPolicyVersion");
  }
  if (outcome !== "pass" && outcome !== "fail") {
    return invalid("outcome");
  }
  if (typeof fresh !== "boolean") {
    return invalid("fresh");
  }
  if (!integer(hints, 0, LIMITS.weight)) {
    return invalid("hints");
  }
  if (!integer(ladder, 0, LIMITS.weight)) {
    return invalid("ladder");
  }
  return success(
    Object.freeze({
      sessionId,
      outcome,
      fresh,
      hints: hints + 0,
      ladder: ladder + 0,
      eligibilityPolicyVersion,
    }),
  );
}

function eventFields(value: unknown): Record<string, unknown> | null {
  if (value === null || typeof value !== "object") {
    return null;
  }
  // Dispatch using an own data descriptor, never a getter or an inherited discriminant.
  const descriptor = Object.getOwnPropertyDescriptor(value, "kind");
  if (!descriptor?.enumerable || !Object.hasOwn(descriptor, "value")) {
    return null;
  }
  switch (descriptor.value) {
    case "practice_observation":
      return record(value, [...concept, "sessionId", "outcome"], ["fresh", "hints", "ladder"]);
    case "eligible_credited_retrieval":
      return record(value, [...concept, ...evidence, "creditDecisionId", "decisionVersion"]);
    case "credited_decision_correction":
      return record(value, [
        ...concept,
        "supersedesDecisionId",
        "replacementDecisionId",
        "decisionVersion",
        "replacement",
        "reasonCode",
      ]);
    case "credited_decision_revocation":
      return record(value, [...concept, "supersedesDecisionId", "reasonCode"]);
    case "review_event_deletion":
      return record(value, [...concept, "targetEventId"]);
    case "review_scope_deletion":
      return record(value, [...envelope, "throughSequence"]);
    default:
      return null;
  }
}

function validateEvent(value: unknown, expectedScope: string): Result<ReviewEvent> {
  const fields = eventFields(value);
  if (!fields) {
    return invalid("events");
  }
  const { schemaVersion, scopeId, eventId, sequence, atMs, kind, conceptId } = fields;
  if (schemaVersion !== 1) {
    return failure("UNSUPPORTED_VERSION", "schemaVersion");
  }
  if (!identifier(scopeId)) {
    return invalid("scopeId");
  }
  if (!identifier(eventId)) {
    return invalid("eventId");
  }
  if (scopeId !== expectedScope) {
    return failure("SCOPE_MISMATCH", "scopeId");
  }
  if (!integer(sequence, 0, maxInteger)) {
    return invalid("sequence");
  }
  if (!isInstant(atMs)) {
    return failure("INVALID_TIMESTAMP", "atMs");
  }
  const base = {
    schemaVersion: 1,
    scopeId,
    eventId,
    sequence: sequence + 0,
    atMs: atMs + 0,
  } as const;
  if (kind === "review_scope_deletion") {
    const { throughSequence } = fields;
    if (!integer(throughSequence, 0, sequence - 1)) {
      return invalid("throughSequence");
    }
    return success(Object.freeze({ ...base, kind, throughSequence: throughSequence + 0 }));
  }
  if (!identifier(conceptId)) {
    return invalid("conceptId");
  }
  const scoped = { ...base, conceptId };
  switch (kind) {
    case "practice_observation": {
      const { sessionId, outcome, fresh, hints, ladder } = fields;
      if (!identifier(sessionId)) {
        return invalid("sessionId");
      }
      if (outcome !== "pass" && outcome !== "fail" && outcome !== "not_observed") {
        return invalid("outcome");
      }
      if (Object.hasOwn(fields, "fresh") && typeof fresh !== "boolean") {
        return invalid("fresh");
      }
      if (Object.hasOwn(fields, "hints") && !integer(hints, 0, LIMITS.weight)) {
        return invalid("hints");
      }
      if (Object.hasOwn(fields, "ladder") && !integer(ladder, 0, LIMITS.weight)) {
        return invalid("ladder");
      }
      return success(
        Object.freeze({
          ...scoped,
          kind,
          sessionId,
          outcome,
          ...(typeof fresh === "boolean" ? { fresh } : {}),
          ...(typeof hints === "number" ? { hints: hints + 0 } : {}),
          ...(typeof ladder === "number" ? { ladder: ladder + 0 } : {}),
        }),
      );
    }
    case "eligible_credited_retrieval": {
      const { creditDecisionId, decisionVersion } = fields;
      if (!identifier(creditDecisionId)) {
        return invalid("creditDecisionId");
      }
      if (decisionVersion !== 1) {
        return invalid("decisionVersion");
      }
      const metadata = credited(fields);
      if (!metadata.ok) {
        return metadata;
      }
      return success(
        Object.freeze({ ...scoped, kind, ...metadata.value, creditDecisionId, decisionVersion }),
      );
    }
    case "credited_decision_correction": {
      const { supersedesDecisionId, replacementDecisionId, decisionVersion, reasonCode } = fields;
      if (
        !identifier(supersedesDecisionId) ||
        !identifier(replacementDecisionId) ||
        supersedesDecisionId === replacementDecisionId ||
        !integer(decisionVersion, 2, maxInteger)
      ) {
        return failure("INVALID_CORRECTION", "decisionVersion");
      }
      if (!label(reasonCode)) {
        return invalid("reasonCode");
      }
      const replacementFields = record(fields.replacement, evidence);
      if (!replacementFields) {
        return invalid("replacement");
      }
      const replacement = credited(replacementFields);
      if (!replacement.ok) {
        return replacement;
      }
      return success(
        Object.freeze({
          ...scoped,
          kind,
          supersedesDecisionId,
          replacementDecisionId,
          decisionVersion,
          reasonCode,
          replacement: replacement.value,
        }),
      );
    }
    case "credited_decision_revocation": {
      const { supersedesDecisionId, reasonCode } = fields;
      if (!identifier(supersedesDecisionId)) {
        return invalid("supersedesDecisionId");
      }
      if (!label(reasonCode)) {
        return invalid("reasonCode");
      }
      return success(Object.freeze({ ...scoped, kind, supersedesDecisionId, reasonCode }));
    }
    case "review_event_deletion": {
      const { targetEventId } = fields;
      if (!identifier(targetEventId)) {
        return invalid("targetEventId");
      }
      return success(Object.freeze({ ...scoped, kind, targetEventId }));
    }
    default:
      return invalid("kind");
  }
}

// Closed schemas have fixed depth and bounded strings. Count string values in every raw entry,
// including duplicates and replacement evidence, before deduplication.
function stringLength(event: ReviewEvent): number {
  let length = 0;
  for (const value of Object.values(event)) {
    if (typeof value === "string") {
      length += value.length;
    }
  }
  if (event.kind === "credited_decision_correction") {
    for (const value of Object.values(event.replacement)) {
      if (typeof value === "string") {
        length += value.length;
      }
    }
  }
  return length;
}

/**
 * Validate inert JSON for a single caller-bound scope. Identical events collapse to their first
 * occurrence; the result is not chronological and does not establish admission or lifecycle validity.
 */
export function validateEvents(scopeId: unknown, events: unknown): Result<readonly ReviewEvent[]> {
  return validateEventsWithBudget(scopeId, events, new StringBudget());
}

export function validateEventsWithBudget(
  scopeId: unknown,
  events: unknown,
  budget: StringBudget,
): Result<readonly ReviewEvent[]> {
  if (!identifier(scopeId)) {
    return invalid("scopeId");
  }
  if (!budget.consume(scopeId)) {
    return failure("RESOURCE_LIMIT_EXCEEDED", "events", LIMITS.aggregateStringLength);
  }
  const length = arrayLength(events);
  if (length !== null && length > LIMITS.rawEvents) {
    return failure("RESOURCE_LIMIT_EXCEEDED", "events", LIMITS.rawEvents);
  }
  const entries = array(events, LIMITS.rawEvents);
  if (!entries) {
    return invalid("events");
  }
  const validated = normalizeEventEntries(scopeId, entries, budget);
  return validated.ok ? deduplicateEvents(validated.value) : validated;
}

// Internal: callers check the raw array envelopes and charge the explicit scope once.
// Retain duplicates until every input entry has been validated and charged.
export function normalizeEventEntries(
  scopeId: string,
  entries: readonly unknown[],
  budget: StringBudget,
): Result<readonly ReviewEvent[]> {
  const validated: ReviewEvent[] = [];
  for (const entry of entries) {
    const result = validateEvent(entry, scopeId);
    if (!result.ok) {
      return result;
    }
    if (!budget.consumeLength(stringLength(result.value))) {
      return failure("RESOURCE_LIMIT_EXCEEDED", "events", LIMITS.aggregateStringLength);
    }
    validated.push(result.value);
  }
  return success(Object.freeze(validated));
}

// Internal: consume normalized entries only. No repeated string-budget charging.
export function deduplicateEvents(
  validated: readonly ReviewEvent[],
): Result<readonly ReviewEvent[]> {
  const identities = new Map<string, string>();
  const sequences = new Set<number>();
  const concepts = new Set<string>();
  const distinct: ReviewEvent[] = [];
  for (const event of validated) {
    const identity = eventIdentity(event);
    const prior = identities.get(event.eventId);
    if (prior !== undefined) {
      if (prior !== identity) {
        return failure("EVENT_ID_CONFLICT", "eventId");
      }
      continue;
    }
    if (sequences.has(event.sequence)) {
      return failure("SEQUENCE_CONFLICT", "sequence");
    }
    if (distinct.length >= LIMITS.distinctEvents) {
      return failure("RESOURCE_LIMIT_EXCEEDED", "events", LIMITS.distinctEvents);
    }
    if ("conceptId" in event) {
      concepts.add(event.conceptId);
      if (concepts.size > LIMITS.concepts) {
        return failure("RESOURCE_LIMIT_EXCEEDED", "conceptId", LIMITS.concepts);
      }
    }
    identities.set(event.eventId, identity);
    sequences.add(event.sequence);
    distinct.push(event);
  }
  return success(Object.freeze(distinct));
}

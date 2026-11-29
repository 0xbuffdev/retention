import type {
  ConceptExplanation,
  ReasonCode,
  ReviewExplanation,
  ReviewReason,
} from "../contracts/projections";
import type { Result } from "../contracts/results";
import { failure, success } from "../errors";
import { normalizedReason, reasonBound } from "../explanation/reasons";
import { array, arrayLength, identifier, integer, LIMITS, record } from "../validation/limits";

const maxReasons = LIMITS.distinctEvents * 5;

function readReasons(input: unknown, remaining: number): Result<readonly ReviewReason[]> {
  const length = arrayLength(input);
  if (length !== null && length > remaining) {
    return failure("RESOURCE_LIMIT_EXCEEDED", "reasons", maxReasons);
  }
  const entries = array(input, remaining);
  if (!entries) {
    return failure("INVALID_EVENT", "reasons");
  }
  const reasons: ReviewReason[] = [];
  for (const entry of entries) {
    const fields = record(entry, ["code"], ["value"]);
    if (!fields) {
      return failure("INVALID_EVENT", "reasons");
    }
    const bound = reasonBound(fields.code);
    if (bound === undefined) {
      return failure("INVALID_EVENT", "code");
    }
    if (bound === null) {
      if (Object.hasOwn(fields, "value")) {
        return failure("INVALID_EVENT", "value");
      }
      reasons.push(normalizedReason(fields.code as ReasonCode));
    } else {
      if (!integer(fields.value, 0, bound)) {
        return failure("INVALID_EVENT", "value");
      }
      reasons.push(normalizedReason(fields.code as ReasonCode, fields.value));
    }
  }
  return success(Object.freeze(reasons));
}

/** Explain a successful replay value; this does not revalidate evidence or run scheduling. */
export function explainReview(input: unknown): Result<ReviewExplanation> {
  const fields = record(input, [
    "identity",
    "concepts",
    "appliedEventIds",
    "controlEventIds",
    "lifecycleReasons",
  ]);
  if (!fields) {
    return failure("INVALID_EVENT", "review");
  }
  const concepts = array(fields.concepts, LIMITS.concepts);
  if (!concepts) {
    return failure("INVALID_EVENT", "concepts");
  }
  const lifecycle = readReasons(fields.lifecycleReasons, maxReasons);
  if (!lifecycle.ok) {
    return lifecycle;
  }
  let remaining = maxReasons - lifecycle.value.length;
  const explanations: ConceptExplanation[] = [];
  const seen = new Set<string>();
  for (const concept of concepts) {
    const projection = record(
      concept,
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
    if (!projection || !identifier(projection.conceptId) || seen.has(projection.conceptId)) {
      return failure("INVALID_EVENT", "conceptId");
    }
    seen.add(projection.conceptId);
    const practice = readReasons(projection.reasons, remaining);
    if (!practice.ok) {
      return practice;
    }
    remaining -= practice.value.length;
    const base = { conceptId: projection.conceptId, practiceReasons: practice.value };
    if (Object.hasOwn(projection, "candidate")) {
      const candidate = record(projection.candidate, [
        "readiness",
        "qualifyingSuccesses",
        "distinctSessions",
        "firstQualifyingAtMs",
        "lastQualifyingAtMs",
        "qualifyingSpanMs",
        "reasons",
      ]);
      if (!candidate) {
        return failure("INVALID_EVENT", "candidate");
      }
      const reasons = readReasons(candidate.reasons, remaining);
      if (!reasons.ok) {
        return reasons;
      }
      remaining -= reasons.value.length;
      explanations.push(Object.freeze({ ...base, candidateReasons: reasons.value }));
    } else {
      explanations.push(Object.freeze(base));
    }
  }
  return success(
    Object.freeze({ lifecycleReasons: lifecycle.value, concepts: Object.freeze(explanations) }),
  );
}

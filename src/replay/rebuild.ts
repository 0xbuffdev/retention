import type { ReconciledObservation } from "../contracts/events";
import type {
  CandidateProjection,
  ConceptProjection,
  ReviewResult,
} from "../contracts/projections";
import type { Result } from "../contracts/results";
import { failure, success } from "../errors";
import { policyIdentity } from "../events/identity";
import { lifecycleReasons } from "../explanation/reasons";
import { projectCandidate } from "../readiness/candidate";
import { isEligibleObservation } from "../readiness/qualification";
import { projectPractice } from "../scheduling/transitions";
import { identifier, LIMITS } from "../validation/limits";
import { validatePolicy } from "../validation/policies";
import { StringBudget } from "../validation/string-budget";
import { reconcile } from "./reconcile";

export function rebuildReview(
  inputPolicy: unknown,
  scopeId: unknown,
  events: unknown,
  nowMs: unknown,
): Result<ReviewResult> {
  return rebuildWithBudget(inputPolicy, scopeId, events, nowMs, new StringBudget());
}

export function rebuildWithBudget(
  inputPolicy: unknown,
  scopeId: unknown,
  events: unknown,
  nowMs: unknown,
  budget: StringBudget,
): Result<ReviewResult> {
  const policy = validatePolicy(inputPolicy);
  if (!policy.ok) {
    return policy;
  }
  if (!budget.consumePolicy(policy.value)) {
    return failure("RESOURCE_LIMIT_EXCEEDED", "events", LIMITS.aggregateStringLength);
  }
  const history = reconcile(scopeId, events, nowMs, budget);
  if (!history.ok) {
    return history;
  }
  const grouped = new Map<string, ReconciledObservation[]>();
  for (const observation of history.value.observations) {
    const group = grouped.get(observation.conceptId);
    if (group) {
      group.push(observation);
    } else {
      grouped.set(observation.conceptId, [observation]);
    }
  }
  const concepts: ConceptProjection[] = [];
  for (const conceptId of history.value.conceptIds) {
    const observations = grouped.get(conceptId) ?? [];
    const practice = projectPractice(policy.value.scheduling, observations);
    if (!practice.ok) {
      return practice;
    }
    if (policy.value.eligibility) {
      const candidate = projectCandidate(
        policy.value.eligibility,
        observations.filter(isEligibleObservation),
      );
      if (!candidate.ok) {
        return candidate;
      }
      concepts.push(Object.freeze({ conceptId, ...practice.value, candidate: candidate.value }));
    } else {
      concepts.push(Object.freeze({ conceptId, ...practice.value }));
    }
  }
  return success(
    Object.freeze({
      identity: Object.freeze({
        schemaVersion: policy.value.schemaVersion,
        algorithmVersion: policy.value.algorithmVersion,
        scopeId: history.value.scopeId,
        policyIdentity: policyIdentity(policy.value),
        evaluatedAtMs: history.value.evaluatedAtMs,
        watermark: history.value.watermark,
      }),
      concepts: Object.freeze(concepts),
      appliedEventIds: history.value.appliedEventIds,
      controlEventIds: history.value.controlEventIds,
      lifecycleReasons: lifecycleReasons(history.value.controls),
    }),
  );
}

// A single-concept query still reconciles the complete scope before selecting evidence.
export function evaluateReadiness(
  inputPolicy: unknown,
  scopeId: unknown,
  conceptId: unknown,
  events: unknown,
  nowMs: unknown,
): Result<CandidateProjection | null> {
  const policy = validatePolicy(inputPolicy);
  if (!policy.ok) {
    return policy;
  }
  if (!identifier(conceptId)) {
    return failure("INVALID_EVENT", "conceptId");
  }
  const budget = new StringBudget();
  if (!budget.consumePolicy(policy.value) || !budget.consume(conceptId)) {
    return failure("RESOURCE_LIMIT_EXCEEDED", "events", LIMITS.aggregateStringLength);
  }
  const history = reconcile(scopeId, events, nowMs, budget);
  if (!history.ok) {
    return history;
  }
  if (!policy.value.eligibility) {
    return success(null);
  }
  return projectCandidate(
    policy.value.eligibility,
    history.value.observations
      .filter(isEligibleObservation)
      .filter((observation) => observation.conceptId === conceptId),
  );
}

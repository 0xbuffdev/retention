import type { ReconciledObservation, ReviewEvent } from "../contracts/events";
import type { Policy } from "../contracts/policies";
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
import { type ReconciledHistory, reconcile, reconcileValidated } from "./reconcile";

export function rebuildReview(
  inputPolicy: unknown,
  scopeId: unknown,
  events: unknown,
  nowMs: unknown,
): Result<ReviewResult> {
  const policy = validatePolicy(inputPolicy);
  if (!policy.ok) {
    return policy;
  }
  const budget = new StringBudget();
  if (!budget.consumePolicy(policy.value)) {
    return failure("RESOURCE_LIMIT_EXCEEDED", "events", LIMITS.aggregateStringLength);
  }
  const history = reconcile(scopeId, events, nowMs, budget);
  return history.ok ? projectReview(policy.value, history.value) : history;
}

// Internal reference rebuild after advance has validated both raw histories.
export function rebuildValidated(
  policy: Policy,
  scopeId: string,
  events: readonly ReviewEvent[],
  nowMs: number,
): Result<ReviewResult> {
  const history = reconcileValidated(scopeId, events, nowMs);
  return history.ok ? projectReview(policy, history.value) : history;
}

function projectReview(policy: Policy, history: ReconciledHistory): Result<ReviewResult> {
  const grouped = new Map<string, ReconciledObservation[]>();
  for (const observation of history.observations) {
    const group = grouped.get(observation.conceptId);
    if (group) {
      group.push(observation);
    } else {
      grouped.set(observation.conceptId, [observation]);
    }
  }
  const concepts: ConceptProjection[] = [];
  for (const conceptId of history.conceptIds) {
    const observations = grouped.get(conceptId) ?? [];
    const practice = projectPractice(policy.scheduling, observations);
    if (!practice.ok) {
      return practice;
    }
    if (policy.eligibility) {
      const candidate = projectCandidate(
        policy.eligibility,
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
        schemaVersion: policy.schemaVersion,
        algorithmVersion: policy.algorithmVersion,
        scopeId: history.scopeId,
        policyIdentity: policyIdentity(policy),
        evaluatedAtMs: history.evaluatedAtMs,
        watermark: history.watermark,
      }),
      concepts: Object.freeze(concepts),
      appliedEventIds: history.appliedEventIds,
      controlEventIds: history.controlEventIds,
      lifecycleReasons: lifecycleReasons(history.controls),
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

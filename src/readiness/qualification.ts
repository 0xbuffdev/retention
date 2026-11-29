import type { ReconciledCreditedObservation, ReconciledObservation } from "../contracts/events";
import type { EligibilityPolicy } from "../contracts/policies";

export type Qualification = "qualifying" | "reset" | "ignore";

// Select credited observations only after reconciliation. The tag describes the host's
// admission decision; it does not authenticate that decision.
export function isEligibleObservation(
  observation: ReconciledObservation,
): observation is ReconciledCreditedObservation {
  return observation.kind === "eligible_credited_retrieval";
}

// Internal classification of validated, surviving credited observations only.
// Matching failures follow onFailure regardless of their freshness, hints or ladder.
export function classifyQualification(
  policy: EligibilityPolicy,
  observation: ReconciledCreditedObservation,
): Qualification {
  if (observation.eligibilityPolicyVersion !== policy.eligibilityPolicyVersion) {
    return policy.onNonqualifying;
  }
  if (observation.outcome === "fail") {
    return policy.onFailure;
  }
  if (
    (policy.requireFresh && !observation.fresh) ||
    observation.hints > policy.maxHints ||
    observation.ladder < policy.minLadder
  ) {
    return policy.onNonqualifying;
  }
  return "qualifying";
}

import type { Policy } from "../contracts/policies";
import type { ConceptRelation } from "../contracts/priority";
import type { ReviewResult } from "../contracts/projections";
import type { Result } from "../contracts/results";
import { failure, success } from "../errors";
import { policyIdentity } from "../events/identity";
import { isInstant } from "../time/elapsed";
import { array, arrayLength, identifier, integer, LIMITS, record } from "./limits";
import { validateReviewResult } from "./projections";
import type { StringBudget } from "./string-budget";

export function validateRankingReview(
  policy: Policy,
  scopeId: unknown,
  input: unknown,
  nowMs: unknown,
  budget: StringBudget,
): Result<ReviewResult> {
  if (!identifier(scopeId)) {
    return failure("INVALID_EVENT", "scopeId");
  }
  if (!isInstant(nowMs)) {
    return failure("INVALID_TIMESTAMP", "nowMs");
  }
  const { scheduling, eligibility } = policy;
  if (
    !budget.consume(
      scopeId,
      policy.algorithmVersion,
      policy.policyId,
      policy.policyVersion,
      scheduling.longProbeAction,
      scheduling.dateArithmetic,
    ) ||
    (scheduling.dateArithmetic === "local_calendar_days" &&
      !budget.consume(
        scheduling.calendarProfile.zoneId,
        scheduling.calendarProfile.rulesVersion,
      )) ||
    (eligibility &&
      !budget.consume(
        eligibility.eligibilityPolicyVersion,
        eligibility.onFailure,
        eligibility.onNonqualifying,
      ))
  ) {
    return failure("RESOURCE_LIMIT_EXCEEDED", "policy", LIMITS.aggregateStringLength);
  }
  const review = validateReviewResult(input, true, budget);
  if (!review.ok) {
    return review;
  }
  const { identity, concepts } = review.value;
  if (identity.scopeId !== scopeId) {
    return failure("SCOPE_MISMATCH", "scopeId");
  }
  if (identity.policyIdentity !== policyIdentity(policy)) {
    return failure("POLICY_MISMATCH", "policyIdentity");
  }
  if (identity.evaluatedAtMs !== nowMs) {
    return failure("REBUILD_REQUIRED", "evaluatedAtMs");
  }
  const lastStage = policy.scheduling.intervalsDays.length - 1;
  for (const concept of concepts) {
    // A final-stage miss under the support action forces support until a pass.
    // A pass clears both consecutive misses and the forced-support flag, so the
    // expected support state is derivable without replaying the observations.
    const forcedSupport =
      concept.consecutiveMisses > 0 &&
      concept.stageIndex === lastStage &&
      scheduling.longProbeAction === "support";
    const expectedSupport =
      forcedSupport || concept.consecutiveMisses >= scheduling.supportAfterMisses;
    if (
      concept.needsSupport !== expectedSupport ||
      (!expectedSupport &&
        ((concept.recommendationKind === "transfer") !==
          (concept.scheduleState === "review_ready") ||
          (concept.recommendationKind === "delayed_retrieval") !==
            (concept.scheduleState !== "review_ready" && concept.stageIndex === lastStage))) ||
      (concept.consecutiveMisses > 0 &&
        concept.stageIndex !== null &&
        (concept.stageIndex !== lastStage || scheduling.longProbeAction === "restart")) ||
      (concept.stageIndex !== null && concept.stageIndex > lastStage) ||
      (concept.scheduleState === "review_ready" && concept.stageIndex !== lastStage) ||
      (concept.candidate !== undefined) !== (policy.eligibility !== undefined) ||
      (concept.dueAtMs === null &&
        (concept.needsSupport ||
          concept.consecutiveMisses !== 0 ||
          concept.advisorySuccesses !== 0)) ||
      (concept.stageIndex !== null && concept.advisorySuccesses === 0) ||
      (concept.dueAtMs !== null && concept.advisorySuccesses + concept.consecutiveMisses === 0)
    ) {
      return failure("INVALID_EVENT", "concepts");
    }
  }
  return review;
}

export function validateRankingLimit(input: unknown): Result<number> {
  if (input === undefined) {
    return success(LIMITS.concepts);
  }
  return integer(input, 0, LIMITS.concepts)
    ? success(input + 0)
    : failure("INVALID_EVENT", "limit");
}

export function validateRelations(
  input: unknown,
  concepts: ReadonlySet<string>,
  budget: StringBudget,
): Result<readonly ConceptRelation[]> {
  if (input === undefined) {
    return success([]);
  }
  const length = arrayLength(input);
  if (length !== null && length > LIMITS.relations) {
    return failure("RESOURCE_LIMIT_EXCEEDED", "relations", LIMITS.relations);
  }
  const entries = array(input, LIMITS.relations);
  if (!entries) {
    return failure("INVALID_RELATION", "relations");
  }
  const relations: ConceptRelation[] = [];
  for (const entry of entries) {
    const fields = record(entry, ["kind", "fromConceptId", "toConceptId"]);
    if (!fields) {
      return failure("INVALID_RELATION", "relations");
    }
    const { kind, fromConceptId, toConceptId } = fields;
    if (
      (kind !== "prerequisite" && kind !== "confusable") ||
      !identifier(fromConceptId) ||
      !identifier(toConceptId) ||
      fromConceptId === toConceptId ||
      !concepts.has(fromConceptId) ||
      !concepts.has(toConceptId)
    ) {
      return failure("INVALID_RELATION", "relations");
    }
    if (!budget.consume(kind, fromConceptId, toConceptId)) {
      return failure("RESOURCE_LIMIT_EXCEEDED", "relations", LIMITS.aggregateStringLength);
    }
    relations.push({ kind, fromConceptId, toConceptId });
  }
  return success(relations);
}

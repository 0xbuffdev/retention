import type { ReviewResult } from "../contracts/projections";
import type { Result } from "../contracts/results";
import { failure } from "../errors";
import { policyIdentity } from "../events/identity";
import { validateClock } from "../validation/clock";
import { deduplicateEvents, normalizeEventEntries } from "../validation/events";
import { array, arrayLength, LIMITS } from "../validation/limits";
import { validatePolicy } from "../validation/policies";
import { validateProjectionIdentity } from "../validation/projections";
import { StringBudget } from "../validation/string-budget";
import { rebuildValidated } from "./rebuild";

export function advanceReview(
  inputPolicy: unknown,
  scopeId: unknown,
  previousIdentity: unknown,
  previousEvents: unknown,
  appendedEvents: unknown,
  nowMs: unknown,
): Result<ReviewResult> {
  const policy = validatePolicy(inputPolicy);
  if (!policy.ok) {
    return policy;
  }
  const clock = validateClock(nowMs);
  if (!clock.ok) {
    return clock;
  }
  const previous = validateProjectionIdentity(previousIdentity);
  if (
    !previous.ok ||
    previous.value.scopeId !== scopeId ||
    previous.value.policyIdentity !== policyIdentity(policy.value)
  ) {
    return failure("REBUILD_REQUIRED", "previousIdentity");
  }
  const previousClock = previous.value.evaluatedAtMs;
  if (previousClock > clock.value) {
    return failure("REBUILD_REQUIRED", "evaluatedAtMs");
  }
  const priorLength = arrayLength(previousEvents);
  const addedLength = arrayLength(appendedEvents);
  if (priorLength === null) {
    return failure("REBUILD_REQUIRED", "previousEvents");
  }
  if (addedLength === null) {
    return failure("INVALID_EVENT", "appendedEvents");
  }
  if (priorLength + addedLength > LIMITS.rawEvents) {
    return failure("RESOURCE_LIMIT_EXCEEDED", "events", LIMITS.rawEvents);
  }
  const prior = array(previousEvents, LIMITS.rawEvents);
  const added = array(appendedEvents, LIMITS.rawEvents);
  if (!prior) {
    return failure("REBUILD_REQUIRED", "previousEvents");
  }
  if (!added) {
    return failure("INVALID_EVENT", "appendedEvents");
  }

  // Validate and charge the entire raw input before either replay. The prior identity
  // supplies a validated scope equal to the explicit caller scope.
  const scope = previous.value.scopeId;
  const budget = new StringBudget();
  if (
    !budget.consumePolicy(policy.value) ||
    !budget.consume(scope, previous.value.algorithmVersion, previous.value.scopeId)
  ) {
    return failure("RESOURCE_LIMIT_EXCEEDED", "events", LIMITS.aggregateStringLength);
  }
  const normalizedPrior = normalizeEventEntries(scope, prior, budget);
  if (!normalizedPrior.ok) {
    return normalizedPrior.errors[0]?.code === "RESOURCE_LIMIT_EXCEEDED"
      ? normalizedPrior
      : failure("REBUILD_REQUIRED", "previousEvents");
  }
  const normalizedAdded = normalizeEventEntries(scope, added, budget);
  if (!normalizedAdded.ok) {
    return normalizedAdded;
  }
  const distinctPrior = deduplicateEvents(normalizedPrior.value);
  if (!distinctPrior.ok) {
    return distinctPrior.errors[0]?.code === "RESOURCE_LIMIT_EXCEEDED"
      ? distinctPrior
      : failure("REBUILD_REQUIRED", "previousEvents");
  }
  const distinctCombined = deduplicateEvents([...normalizedPrior.value, ...normalizedAdded.value]);
  if (!distinctCombined.ok) {
    return distinctCombined;
  }

  // Reconstruct the complete prior result rather than trusting its projection or an opaque
  // snapshot. Both histories use the same reference reconciliation and projection logic.
  const reconstructed = rebuildValidated(policy.value, scope, distinctPrior.value, previousClock);
  if (!reconstructed.ok || reconstructed.value.identity.watermark !== previous.value.watermark) {
    return failure("REBUILD_REQUIRED", "previousEvents");
  }
  return rebuildValidated(policy.value, scope, distinctCombined.value, clock.value);
}

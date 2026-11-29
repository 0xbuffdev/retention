import type { ReviewResult } from "../contracts/projections";
import type { Result } from "../contracts/results";
import { failure } from "../errors";
import { policyIdentity } from "../events/identity";
import { validateClock } from "../validation/clock";
import { array, arrayLength, LIMITS } from "../validation/limits";
import { validatePolicy } from "../validation/policies";
import { validateProjectionIdentity } from "../validation/projections";
import { StringBudget } from "../validation/string-budget";
import { rebuildReview, rebuildWithBudget } from "./rebuild";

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

  // Reconstruct the prior result rather than trusting its projection or an opaque snapshot.
  const reconstructed = rebuildReview(policy.value, scopeId, prior, previousClock);
  if (!reconstructed.ok || reconstructed.value.identity.watermark !== previous.value.watermark) {
    return failure("REBUILD_REQUIRED", "previousEvents");
  }
  // Validate raw combined bounds, identities and lifecycle again using the reference operation.
  const budget = new StringBudget();
  if (!budget.consume(previous.value.algorithmVersion, previous.value.scopeId)) {
    return failure("RESOURCE_LIMIT_EXCEEDED", "events", LIMITS.aggregateStringLength);
  }
  return rebuildWithBudget(policy.value, scopeId, [...prior, ...added], clock.value, budget);
}

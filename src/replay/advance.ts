import type { ReviewResult } from "../contracts/projections";
import type { Result } from "../contracts/results";
import { failure } from "../errors";
import { policyIdentity } from "../events/identity";
import { validateClock } from "../validation/clock";
import { array, arrayLength, LIMITS, record } from "../validation/limits";
import { validatePolicy } from "../validation/policies";
import { rebuildReview } from "./rebuild";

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
  const previous = record(previousIdentity, [
    "schemaVersion",
    "algorithmVersion",
    "scopeId",
    "policyIdentity",
    "evaluatedAtMs",
    "watermark",
  ]);
  if (
    !previous ||
    previous.schemaVersion !== policy.value.schemaVersion ||
    previous.algorithmVersion !== policy.value.algorithmVersion ||
    previous.scopeId !== scopeId ||
    previous.policyIdentity !== policyIdentity(policy.value) ||
    typeof previous.watermark !== "string"
  ) {
    return failure("REBUILD_REQUIRED", "previousIdentity");
  }
  const previousClock = validateClock(previous.evaluatedAtMs);
  if (!previousClock.ok || previousClock.value > clock.value) {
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
  const reconstructed = rebuildReview(policy.value, scopeId, prior, previousClock.value);
  if (!reconstructed.ok || reconstructed.value.identity.watermark !== previous.watermark) {
    return failure("REBUILD_REQUIRED", "previousEvents");
  }
  // Validate raw combined bounds, identities and lifecycle again using the reference operation.
  return rebuildReview(policy.value, scopeId, [...prior, ...added], clock.value);
}

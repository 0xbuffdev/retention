import type { ReconciledObservation, ReviewControl, ReviewEvent } from "../contracts/events";
import type { Result } from "../contracts/results";
import { failure, success } from "../errors";
import { resolveCreditChains } from "../events/corrections";
import { resolveDeletions } from "../events/deletions";
import { compareObservations, compareSequence } from "../events/ordering";
import { validateClock } from "../validation/clock";
import { validateEventsWithBudget } from "../validation/events";
import { identifier } from "../validation/limits";
import { StringBudget } from "../validation/string-budget";
import { historyWatermark } from "./watermark";

export type ReconciledHistory = {
  readonly scopeId: string;
  readonly evaluatedAtMs: number;
  readonly conceptIds: readonly string[];
  readonly observations: readonly ReconciledObservation[];
  readonly appliedEventIds: readonly string[];
  readonly controls: readonly ReviewControl[];
  readonly controlEventIds: readonly string[];
  readonly watermark: string;
};

/** Internal full-history reconciliation. No policy, projection or admission decision is produced. */
export function reconcile(
  scopeId: unknown,
  input: unknown,
  nowMs: unknown,
  budget = new StringBudget(),
): Result<ReconciledHistory> {
  if (!identifier(scopeId)) {
    return failure("INVALID_EVENT", "scopeId");
  }
  const validated = validateEventsWithBudget(scopeId, input, budget);
  if (!validated.ok) {
    return validated;
  }
  const clock = validateClock(nowMs);
  if (!clock.ok) {
    return clock;
  }
  return reconcileValidated(scopeId, validated.value, clock.value);
}

// Internal: the public orchestration has already checked the clock, normalized
// and deduplicated the complete input. Never accept this path from a public caller.
export function reconcileValidated(
  scopeId: string,
  validated: readonly ReviewEvent[],
  evaluatedAtMs: number,
): Result<ReconciledHistory> {
  const events = [...validated].sort(compareSequence);

  // Validate the entire decision history even when a deletion would suppress its output.
  const credit = resolveCreditChains(events, evaluatedAtMs);
  if (!credit.ok) {
    return credit;
  }
  const deletion = resolveDeletions(events, credit.value.rootByEventId);
  if (!deletion.ok) {
    return deletion;
  }
  const { rootEventIds, throughSequence } = deletion.value;
  const conceptIds = new Set<string>();
  const observations: ReconciledObservation[] = [];
  const controls: ReviewControl[] = [];

  function append(rootEventId: string, observation: ReconciledObservation): void {
    if (
      !rootEventIds.has(rootEventId) &&
      observation.sequence > throughSequence &&
      observation.atMs <= evaluatedAtMs
    ) {
      observations.push(observation);
    }
  }

  for (const event of events) {
    if ("conceptId" in event) {
      conceptIds.add(event.conceptId);
    }
    if (event.kind === "practice_observation") {
      append(event.eventId, event);
    } else if (event.kind !== "eligible_credited_retrieval") {
      controls.push(event);
    }
  }
  for (const { rootEventId, observation } of credit.value.active) {
    append(rootEventId, observation);
  }
  observations.sort(compareObservations);

  return success(
    Object.freeze({
      scopeId,
      evaluatedAtMs,
      conceptIds: Object.freeze([...conceptIds].sort()),
      observations: Object.freeze(observations),
      appliedEventIds: Object.freeze(observations.map((event) => event.eventId)),
      controls: Object.freeze(controls),
      controlEventIds: Object.freeze(controls.map((event) => event.eventId)),
      watermark: historyWatermark(events),
    }),
  );
}

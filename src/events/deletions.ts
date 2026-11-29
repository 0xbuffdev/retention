import type { ReviewEvent } from "../contracts/events";
import type { Result } from "../contracts/results";
import { failure, success } from "../errors";

type Suppression = {
  readonly rootEventIds: ReadonlySet<string>;
  readonly throughSequence: number;
};

// Resolve deletion targets against the complete event index, not just earlier arrivals.
// The credit index maps every root, correction and revocation to its original event.
export function resolveDeletions(
  events: readonly ReviewEvent[],
  creditRoots: ReadonlyMap<string, string>,
): Result<Suppression> {
  const byEventId = new Map(events.map((event) => [event.eventId, event]));
  const rootEventIds = new Set<string>();
  let throughSequence = -1;

  for (const event of events) {
    if (event.kind === "review_scope_deletion") {
      throughSequence = Math.max(throughSequence, event.throughSequence);
      continue;
    }
    if (event.kind !== "review_event_deletion") {
      continue;
    }
    const target = byEventId.get(event.targetEventId);
    if (target === undefined) {
      // An absent target is a tombstone; the original control remains in the watermark.
      rootEventIds.add(event.targetEventId);
      continue;
    }
    if (
      target.kind === "review_event_deletion" ||
      target.kind === "review_scope_deletion" ||
      target.conceptId !== event.conceptId
    ) {
      return failure("INVALID_EVENT", "targetEventId");
    }
    rootEventIds.add(creditRoots.get(target.eventId) ?? target.eventId);
  }
  return success({ rootEventIds, throughSequence });
}

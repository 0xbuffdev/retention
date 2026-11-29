import type { ReviewEvent } from "../contracts/events";

function compareNumber(left: number, right: number): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

export function compareSequence(left: ReviewEvent, right: ReviewEvent): number {
  return compareNumber(left.sequence, right.sequence);
}

type EffectiveObservation = Pick<ReviewEvent, "atMs" | "sequence" | "eventId">;

export function compareObservations(
  left: EffectiveObservation,
  right: EffectiveObservation,
): number {
  return (
    compareNumber(left.atMs, right.atMs) ||
    compareNumber(left.sequence, right.sequence) ||
    (left.eventId < right.eventId ? -1 : left.eventId > right.eventId ? 1 : 0)
  );
}

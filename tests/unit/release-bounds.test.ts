import { describe, expect, it } from "vitest";
import type { PracticeObservation, Result } from "../../src/index";
import { advanceReview, evaluateReadiness, rebuildReview, validateEvents } from "../../src/index";
import { elapsedPolicy } from "../fixtures/policy";

const scope = "s".repeat(128);
const maximum = 4_000_000;
const policy = elapsedPolicy();
const event: PracticeObservation = {
  schemaVersion: 1,
  eventId: "e".repeat(64),
  scopeId: scope,
  sequence: 0,
  atMs: 0,
  kind: "practice_observation",
  conceptId: "c".repeat(64),
  sessionId: "s".repeat(64),
  outcome: "pass",
};

function units(input: unknown): number {
  if (typeof input === "string") {
    return input.length;
  }
  if (input !== null && typeof input === "object") {
    return Object.values(input).reduce((total: number, item) => total + units(item), 0);
  }
  return 0;
}

function eventsWithUnits(target: number): PracticeObservation[] {
  const shortest = { ...event, eventId: "a", conceptId: "b", sessionId: "c", sequence: 1 };
  const minimum = units(shortest);
  const count = Math.floor((target - minimum) / units(event));
  let extra = target - count * units(event) - minimum;
  const tail = { ...shortest };
  for (const field of ["eventId", "conceptId", "sessionId"] as const) {
    const length = Math.min(extra, 127);
    tail[field] = tail[field].padEnd(length + 1, "x");
    extra -= length;
  }
  expect(extra).toBe(0);
  const events = [...Array.from({ length: count }, () => event), tail];
  expect(units(events)).toBe(target);
  return events;
}

function value<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error("Expected success at resource boundary");
  }
  return result.value;
}

const exceeded = {
  ok: false,
  errors: [{ code: "RESOURCE_LIMIT_EXCEEDED", field: "events", limit: maximum }],
};

describe("release conformance: aggregate ordinary string limits", () => {
  it("counts explicit scope and raw duplicate events before normalization", () => {
    const events = eventsWithUnits(maximum - scope.length);
    expect(value(validateEvents(scope, events))).toHaveLength(2);
    expect(validateEvents(scope, [...events, event])).toEqual(exceeded);
    expect(rebuildReview(policy, scope, events, 0)).toEqual(exceeded);
  });

  it("includes policy, readiness concept, and prior identity in the per-call budget", () => {
    const events = eventsWithUnits(maximum - scope.length - units(policy));
    const review = value(rebuildReview(policy, scope, events, 0));
    expect(review.concepts).toHaveLength(2);
    expect(rebuildReview(policy, scope, [...events, event], 0)).toEqual(exceeded);
    expect(evaluateReadiness(policy, scope, event.conceptId, events, 0)).toEqual(exceeded);
    const previous = value(rebuildReview(policy, scope, [event], 0));
    expect(advanceReview(policy, scope, previous.identity, [event], events.slice(1), 0)).toEqual(
      exceeded,
    );
    const within = eventsWithUnits(
      maximum -
        scope.length -
        units(policy) -
        previous.identity.algorithmVersion.length -
        previous.identity.scopeId.length,
    );
    const advanced = value(
      advanceReview(policy, scope, previous.identity, [event], within.slice(1), 0),
    );
    expect(advanced).toEqual(value(rebuildReview(policy, scope, within, 0)));
  });

  it("rejects an oversized all-prior input before reconstructing the prefix", () => {
    const events = eventsWithUnits(maximum - scope.length - units(policy));
    const review = value(rebuildReview(policy, scope, events, 0));
    expect(advanceReview(policy, scope, review.identity, events, [], 0)).toEqual(exceeded);
    expect(advanceReview(policy, scope, review.identity, [...events, event], [], 0)).toEqual(
      exceeded,
    );
    // The aggregate bound takes precedence over a mismatched prior watermark.
    const wrongIdentity = { ...review.identity, watermark: "[]" };
    expect(advanceReview(policy, scope, wrongIdentity, events, [], 0)).toEqual(exceeded);

    const within = eventsWithUnits(
      maximum -
        scope.length -
        units(policy) -
        review.identity.algorithmVersion.length -
        review.identity.scopeId.length,
    );
    const exact = value(rebuildReview(policy, scope, within, 0));
    expect(value(advanceReview(policy, scope, exact.identity, within, [], 0))).toEqual(exact);
    expect(advanceReview(policy, scope, wrongIdentity, within, [], 0)).toEqual({
      ok: false,
      errors: [{ code: "REBUILD_REQUIRED", field: "previousEvents" }],
    });
  });
});

import { describe, expect, it } from "vitest";
import type {
  CreditedDecisionCorrection,
  CreditedDecisionRevocation,
  EligibleCreditedRetrieval,
  PracticeObservation,
  ReviewEvent,
  ReviewEventDeletion,
  ReviewScopeDeletion,
} from "../../src/contracts/events";
import { compareObservations } from "../../src/events/ordering";
import { reconcile } from "../../src/replay/reconcile";

const scopeId = "scope";
const conceptId = "concept";
const envelope = { schemaVersion: 1, scopeId, conceptId } as const;
const evidence = {
  sessionId: "session",
  outcome: "pass",
  fresh: true,
  hints: 0,
  ladder: 3,
  eligibilityPolicyVersion: "v1",
} as const;

function practice(sequence: number, atMs = sequence): PracticeObservation {
  return {
    ...envelope,
    kind: "practice_observation",
    eventId: `practice-${sequence}`,
    sequence,
    atMs,
    sessionId: "practice-session",
    outcome: "not_observed",
  };
}

function root(sequence: number, atMs = sequence): EligibleCreditedRetrieval {
  return {
    ...envelope,
    ...evidence,
    kind: "eligible_credited_retrieval",
    eventId: `root-${sequence}`,
    sequence,
    atMs,
    creditDecisionId: `decision-${sequence}`,
    decisionVersion: 1,
  };
}

function correct(
  sequence: number,
  target: number,
  decisionVersion: number,
): CreditedDecisionCorrection {
  return {
    ...envelope,
    kind: "credited_decision_correction",
    eventId: `correction-${sequence}`,
    sequence,
    atMs: sequence,
    supersedesDecisionId: `decision-${target}`,
    replacementDecisionId: `decision-${sequence}`,
    decisionVersion,
    replacement: { ...evidence, outcome: "fail", hints: 2, sessionId: "replacement-session" },
    reasonCode: "corrected",
  };
}

function revoke(sequence: number, target: number): CreditedDecisionRevocation {
  return {
    ...envelope,
    kind: "credited_decision_revocation",
    eventId: `revocation-${sequence}`,
    sequence,
    atMs: sequence,
    supersedesDecisionId: `decision-${target}`,
    reasonCode: "revoked",
  };
}

function remove(sequence: number, targetEventId: string): ReviewEventDeletion {
  return {
    ...envelope,
    kind: "review_event_deletion",
    eventId: `deletion-${sequence}`,
    sequence,
    atMs: sequence,
    targetEventId,
  };
}

function cutoff(sequence: number, throughSequence: number): ReviewScopeDeletion {
  return {
    schemaVersion: 1,
    scopeId,
    kind: "review_scope_deletion",
    eventId: `cutoff-${sequence}`,
    sequence,
    atMs: sequence,
    throughSequence,
  };
}

function replay(events: unknown, nowMs = 100) {
  const result = reconcile(scopeId, events, nowMs);
  if (!result.ok) {
    throw new Error(JSON.stringify(result.errors));
  }
  return result.value;
}

describe("canonical reconciliation", () => {
  it("returns a frozen empty history and canonical empty watermark", () => {
    const history = replay([], -0);
    expect(history).toEqual({
      scopeId,
      evaluatedAtMs: 0,
      conceptIds: [],
      observations: [],
      appliedEventIds: [],
      controls: [],
      controlEventIds: [],
      watermark: "[]",
    });
    expect(Object.isFrozen(history)).toBe(true);
    expect(Object.isFrozen(history.observations)).toBe(true);
    expect(Object.isFrozen(history.appliedEventIds)).toBe(true);
    expect(Object.isFrozen(history.controls)).toBe(true);
    expect(Object.isFrozen(history.controlEventIds)).toBe(true);
  });

  it("orders by effective time, root sequence and ASCII ID", () => {
    const early = practice(8, -10);
    const first = root(1, 2);
    const second = practice(3, 2);
    const replacement = correct(9, 1, 2);
    const history = replay([second, replacement, early, first]);
    expect(history.appliedEventIds).toEqual(["practice-8", "correction-9", "practice-3"]);
    expect(history.observations[1]).toEqual({
      ...first,
      ...replacement.replacement,
      eventId: replacement.eventId,
      creditDecisionId: replacement.replacementDecisionId,
      decisionVersion: 2,
    });
    expect(history.controlEventIds).toEqual(["correction-9"]);
    expect(compareObservations({ ...first, eventId: "Z" }, { ...first, eventId: "a" })).toBe(-1);
    expect(
      compareObservations(practice(1, -8_640_000_000_000_000), practice(2, 8_640_000_000_000_000)),
    ).toBe(-1);
  });

  it("uses a fixed canonical JSON watermark for the complete distinct stream", () => {
    const event = practice(1, 0);
    const reversed = Object.fromEntries(Object.entries(event).reverse());
    const expected =
      '[{"atMs":0,"conceptId":"concept","eventId":"practice-1",' +
      '"kind":"practice_observation","outcome":"not_observed","schemaVersion":1,' +
      '"scopeId":"scope","sequence":1,"sessionId":"practice-session"}]';
    expect(replay([reversed, event]).watermark).toBe(expected);
    expect(replay([event], -1).watermark).toBe(expected);
    expect(replay([{ ...event, outcome: "pass" }]).watermark).not.toBe(expected);
    const deleted = replay([event, remove(2, event.eventId)]);
    expect(deleted.appliedEventIds).toEqual([]);
    expect(deleted.watermark).not.toBe(expected);
    expect(JSON.parse(deleted.watermark)).toEqual([event, remove(2, event.eventId)]);
  });

  it("is invariant under repeated seeded permutations and exact duplicates", () => {
    const events: readonly ReviewEvent[] = Object.freeze([
      root(1, 4),
      practice(2, 0),
      correct(3, 1, 2),
      root(4, 1),
      revoke(5, 4),
      remove(6, "missing"),
      cutoff(7, 1),
      practice(8, 200),
      root(9, -10),
      correct(10, 9, 2),
    ]);
    const expected = replay(events);
    let state = 17;
    for (let run = 0; run < 24; run += 1) {
      const shuffled = [...events, ...events];
      for (let i = shuffled.length - 1; i > 0; i -= 1) {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        const j = state % (i + 1);
        const left = shuffled[i];
        const right = shuffled[j];
        if (left === undefined || right === undefined) {
          throw new Error("Invalid fixture index");
        }
        shuffled[i] = right;
        shuffled[j] = left;
      }
      expect(replay(shuffled)).toEqual(expected);
    }
    expect(expected.appliedEventIds).toEqual(["correction-10", "practice-2"]);
    expect(expected.controlEventIds).toEqual([
      "correction-3",
      "revocation-5",
      "deletion-6",
      "cutoff-7",
      "correction-10",
    ]);
  });

  it("retains only the latest replacement and does not turn corrections into successes", () => {
    const first = root(1, -5);
    const second = correct(2, 1, 2);
    const third = {
      ...correct(3, 2, 3),
      replacement: { ...evidence, sessionId: "latest", outcome: "pass" as const },
    };
    const history = replay([third, first, second]);
    expect(history.observations).toEqual([
      {
        ...first,
        ...third.replacement,
        eventId: third.eventId,
        creditDecisionId: third.replacementDecisionId,
        decisionVersion: 3,
      },
    ]);
    expect(Object.isFrozen(history.observations[0])).toBe(true);
    expect(replay([third, first, revoke(4, 3), second]).observations).toEqual([]);
  });

  it("rejects invalid decision chains", () => {
    const cases = [
      [root(1), correct(2, 1, 2), correct(3, 1, 2)],
      [root(1), correct(2, 1, 2), revoke(3, 1)],
      [root(1), revoke(2, 1), correct(3, 1, 2)],
      [root(1), revoke(2, 1), revoke(3, 1)],
      [root(1), correct(2, 1, 3)],
      [root(1), { ...correct(2, 1, 2), conceptId: "other" }],
      [root(1), { ...revoke(2, 1), conceptId: "other" }],
      [root(1), { ...root(2), creditDecisionId: "decision-1" }],
      [root(1), correct(2, 1, 2), { ...root(3), creditDecisionId: "decision-2" }],
      [root(1), correct(2, 1, 2), { ...correct(3, 2, 3), replacementDecisionId: "decision-1" }],
      [root(1), root(2), { ...correct(3, 1, 2), replacementDecisionId: "decision-2" }],
      [root(1), revoke(2, 1), { ...root(3), creditDecisionId: "decision-1" }],
    ];
    for (const events of cases) {
      const result = reconcile(scopeId, events, 100);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errors[0]?.code).toBe("INVALID_CORRECTION");
        expect(result).not.toHaveProperty("value");
      }
    }
  });

  it("rejects missing or not-yet-declared decisions, including post-erasure histories", () => {
    for (const events of [
      [correct(2, 1, 2)],
      [revoke(2, 1)],
      [correct(1, 2, 2), root(2)],
      [correct(1, 2, 2), correct(2, 1, 3)],
      [cutoff(3, 1), correct(4, 1, 2)],
      [practice(1), revoke(2, 1)],
    ]) {
      expect(reconcile(scopeId, events, 100)).toEqual({
        ok: false,
        errors: [{ code: "MISSING_CORRECTION_TARGET", field: "supersedesDecisionId" }],
      });
    }
  });

  it("excludes future observations but rejects future credit controls even when suppressed", () => {
    const future = root(1, 30);
    const replacement = correct(2, 1, 2);
    expect(replay([future, replacement], 2).observations).toEqual([]);
    expect(replay([future, replacement], 30).appliedEventIds).toEqual(["correction-2"]);
    expect(replay([practice(3, 30)], 29).observations).toEqual([]);
    expect(replay([practice(3, 30)], 30).appliedEventIds).toEqual(["practice-3"]);
    for (const control of [replacement, revoke(2, 1)]) {
      expect(reconcile(scopeId, [future, control, remove(3, "root-1")], 1)).toEqual({
        ok: false,
        errors: [{ code: "INVALID_TIMESTAMP", field: "atMs" }],
      });
    }
  });

  it("validates explicit clocks, scope, identity conflicts and raw bounds", () => {
    for (const clock of [undefined, null, 0.1, Number.NaN, 8_640_000_000_000_001]) {
      expect(reconcile(scopeId, [], clock)).toEqual({
        ok: false,
        errors: [{ code: "INVALID_TIMESTAMP", field: "nowMs" }],
      });
    }
    expect(reconcile(scopeId, [{ ...practice(1), scopeId: "other" }], 100)).toEqual({
      ok: false,
      errors: [{ code: "SCOPE_MISMATCH", field: "scopeId" }],
    });
    expect(reconcile(scopeId, [practice(1), { ...practice(1), atMs: 2 }], 100)).toEqual({
      ok: false,
      errors: [{ code: "EVENT_ID_CONFLICT", field: "eventId" }],
    });
    expect(reconcile(scopeId, [practice(1), root(1)], 100)).toEqual({
      ok: false,
      errors: [{ code: "SEQUENCE_CONFLICT", field: "sequence" }],
    });
    expect(reconcile(scopeId, new Array(20_001), 100)).toEqual({
      ok: false,
      errors: [{ code: "RESOURCE_LIMIT_EXCEEDED", field: "events", limit: 20_000 }],
    });
    expect(reconcile(scopeId, [{ ...practice(1), secret: "private-canary" }], 100)).toEqual({
      ok: false,
      errors: [{ code: "INVALID_EVENT", field: "events" }],
    });
  });
});

describe("deletion controls", () => {
  it("retains missing targets and suppresses late observations at any clock", () => {
    const deletion = remove(1, "practice-3");
    expect(replay([deletion], 0).controlEventIds).toEqual(["deletion-1"]);
    const late = practice(3, -5);
    expect(replay([late, deletion], 0).appliedEventIds).toEqual([]);
    expect(replay([late, deletion], 0).watermark).not.toBe(replay([deletion], 0).watermark);
  });

  it("suppresses a whole chain when any root or replacement is targeted", () => {
    for (const target of ["root-2", "correction-3", "correction-5"]) {
      const events = [remove(1, target), root(2), correct(3, 2, 2), correct(5, 3, 3)];
      expect(replay(events).observations).toEqual([]);
      expect(replay([...events, correct(6, 5, 4)]).observations).toEqual([]);
    }
  });

  it("accepts a revocation target and retains the suppression control", () => {
    const events = [remove(1, "revocation-4"), root(2), correct(3, 2, 2), revoke(4, 3)];
    expect(replay(events).observations).toEqual([]);
    expect(replay(events).controlEventIds).toEqual(["deletion-1", "correction-3", "revocation-4"]);
  });

  it("rejects known cross-concept targets and deletion-of-deletion targets", () => {
    for (const target of [
      { ...practice(2), conceptId: "other" },
      { ...root(2), conceptId: "other" },
      remove(2, "missing"),
      cutoff(2, 0),
    ]) {
      expect(reconcile(scopeId, [remove(1, target.eventId), target], 100)).toEqual({
        ok: false,
        errors: [{ code: "INVALID_EVENT", field: "targetEventId" }],
      });
    }
    expect(reconcile(scopeId, [remove(1, "deletion-1")], 100).ok).toBe(false);
  });

  it("uses the highest inclusive scope cutoff and does not resurrect corrected roots", () => {
    const events = [
      root(1, 0),
      practice(2, 0),
      cutoff(3, 2),
      root(4, 0),
      correct(5, 1, 2),
      cutoff(6, 1),
      practice(7, 0),
    ];
    expect(replay(events).appliedEventIds).toEqual(["root-4", "practice-7"]);
    expect(replay(events, 5).appliedEventIds).toEqual(["root-4", "practice-7"]);
    expect(replay([...events, cutoff(8, 4)]).appliedEventIds).toEqual(["practice-7"]);
    expect(replay([root(1, 0), cutoff(3, 1)], 0).observations).toEqual([]);
  });

  it("does not hide invalid corrections behind tombstones or scope cutoffs", () => {
    const malformed = [root(1), correct(2, 1, 2), correct(3, 1, 2)];
    for (const deletion of [remove(4, "root-1"), cutoff(4, 3)]) {
      expect(reconcile(scopeId, [...malformed, deletion], 100)).toEqual({
        ok: false,
        errors: [{ code: "INVALID_CORRECTION", field: "supersedesDecisionId" }],
      });
    }
  });
});

describe("bounded reconciliation", () => {
  it("resolves a maximum-size deep correction chain without recursion", () => {
    const events = [
      root(0, 0),
      ...Array.from({ length: 9999 }, (_, i) => correct(i + 1, i, i + 2)),
    ];
    const history = replay(events.reverse(), 10_000);
    expect(history.appliedEventIds).toEqual(["correction-9999"]);
    expect(history.controlEventIds).toHaveLength(9999);
    expect(history.observations[0]?.sequence).toBe(0);
    expect(JSON.parse(history.watermark)).toHaveLength(10_000);
  });

  it("resolves thousands of deletion controls with a complete event index", () => {
    const observations = Array.from({ length: 5000 }, (_, i) => practice(i, 0));
    const deletions = observations.map((event, i) => remove(5000 + i, event.eventId));
    const history = replay([...deletions, ...observations], 0);
    expect(history.appliedEventIds).toEqual([]);
    expect(history.controlEventIds).toHaveLength(5000);
    expect(JSON.parse(history.watermark)).toHaveLength(10_000);
  });
});

import { describe, expect, it } from "vitest";
import type { EligibleCreditedRetrieval, PracticeObservation, ReviewEvent } from "../../src/index";
import { advanceReview, evaluateReadiness, explainReview, rebuildReview } from "../../src/index";
import { elapsedPolicy, localPolicy } from "../fixtures/policy";

const day = 86_400_000;
const scope = "scope";
const concept = "concept";

function policy(intervalsDays = [1, 3, 7, 16, 35]) {
  const input = elapsedPolicy();
  return { ...input, scheduling: { ...input.scheduling, intervalsDays } };
}

function withEligibility() {
  return {
    ...policy(),
    eligibility: {
      eligibilityPolicyVersion: "v1",
      minSuccesses: 3,
      minSessions: 2,
      minSpanMs: day,
      requireFresh: true,
      maxHints: 0,
      minLadder: 3,
      onFailure: "reset",
      onNonqualifying: "ignore",
    },
  };
}

function practice(
  sequence: number,
  atMs: number,
  outcome: PracticeObservation["outcome"] = "pass",
): PracticeObservation {
  return {
    schemaVersion: 1,
    scopeId: scope,
    conceptId: concept,
    eventId: `practice-${sequence}`,
    sequence,
    atMs,
    kind: "practice_observation",
    sessionId: "practice",
    outcome,
  };
}

function credit(sequence: number, atMs: number, sessionId = "session"): EligibleCreditedRetrieval {
  return {
    schemaVersion: 1,
    scopeId: scope,
    conceptId: concept,
    eventId: `credit-${sequence}`,
    sequence,
    atMs,
    kind: "eligible_credited_retrieval",
    sessionId,
    outcome: "pass",
    fresh: true,
    hints: 0,
    ladder: 3,
    eligibilityPolicyVersion: "v1",
    creditDecisionId: `decision-${sequence}`,
    decisionVersion: 1,
  };
}

function value<T>(
  result:
    | { readonly ok: true; readonly value: T }
    | { readonly ok: false; readonly errors: readonly unknown[] },
): T {
  if (!result.ok) {
    throw new Error(JSON.stringify(result.errors));
  }
  return result.value;
}

function projection(events: unknown, nowMs = 100 * day, input: unknown = policy()) {
  const result = value(rebuildReview(input, scope, events, nowMs));
  const first = result.concepts[0];
  if (!first) {
    throw new Error("expected concept");
  }
  return first;
}

describe("practice review transitions", () => {
  it("follows the independently derived progression and renews maintenance", () => {
    const history = [0, 1, 4, 11, 27, 62, 92].map((at, sequence) => practice(sequence, at * day));
    for (const [index, due] of [1, 4, 11, 27, 62, 92, 122].entries()) {
      const result = projection(history.slice(0, index + 1));
      expect(result.dueAtMs).toBe(due * day);
      expect(result.stageIndex).toBe(Math.min(index, 4));
      expect(result.scheduleState).toBe(index < 5 ? "reviewing" : "review_ready");
      expect(result.recommendationKind).toBe(
        index < 4 ? "ordinary" : index === 4 ? "delayed_retrieval" : "transfer",
      );
    }
    expect(projection([practice(0, 0)], 0, policy([2, 8])).dueAtMs).toBe(2 * day);
  });

  it("retains early due and stage, counts advisory passes and tracks unobserved attempts", () => {
    const result = projection([practice(0, 0), practice(1, 1), practice(2, 2, "not_observed")]);
    expect(result).toMatchObject({
      stageIndex: 0,
      dueAtMs: day,
      lastSeenAtMs: 2,
      advisorySuccesses: 2,
      consecutiveMisses: 0,
      readiness: "developing",
    });
    expect(result.reasons.map((reason) => reason.code)).toEqual([
      "FIRST_PASS",
      "EARLY_PASS",
      "NO_OBSERVATION",
    ]);
    expect(projection([practice(0, 0, "not_observed")])).toMatchObject({
      scheduleState: "learning",
      readiness: "unknown",
      dueAtMs: null,
      lastSeenAtMs: 0,
    });
    expect(projection([practice(0, day)], 0)).toMatchObject({
      scheduleState: "unobserved",
      readiness: "unknown",
      dueAtMs: null,
      lastSeenAtMs: null,
    });
    expect(value(rebuildReview(policy(), scope, [], 0)).concepts).toEqual([]);
  });

  it("restarts on short misses, recommends support at threshold and resets on pass", () => {
    const events = [practice(0, 0), practice(1, 1, "fail"), practice(2, 2, "fail")];
    expect(projection(events)).toMatchObject({
      scheduleState: "learning",
      stageIndex: null,
      dueAtMs: day + 2,
      consecutiveMisses: 2,
      needsSupport: true,
      recommendationKind: "support",
    });
    expect(projection([...events, practice(3, 3)])).toMatchObject({
      stageIndex: 0,
      dueAtMs: day + 3,
      consecutiveMisses: 0,
      needsSupport: false,
      advisorySuccesses: 2,
    });
  });

  it.each(["restart", "support", "keep"] as const)(
    "applies %s at final stage and maintenance",
    (action) => {
      const input = policy([1]);
      input.scheduling.longProbeAction = action;
      for (const maintained of [false, true]) {
        const events = maintained ? [practice(0, 0), practice(1, day)] : [practice(0, 0)];
        const failed = [...events, practice(2, day + 1, "fail")];
        expect(projection(failed, 100 * day, input)).toMatchObject({
          stageIndex: action === "restart" ? null : 0,
          scheduleState:
            action === "restart" ? "learning" : maintained ? "review_ready" : "reviewing",
          dueAtMs: 2 * day + 1,
          needsSupport: action === "support",
        });
        expect(projection([...failed, practice(3, day + 2)], 100 * day, input).needsSupport).toBe(
          false,
        );
      }
    },
  );

  it("uses explicit calendar rules and rejects overflow without a partial projection", () => {
    const input = localPolicy();
    input.scheduling.intervalsDays = [1];
    const start = Date.UTC(2024, 2, 9, 7, 30);
    expect(projection([practice(0, start)], start, input).dueAtMs).toBe(
      Date.UTC(2024, 2, 10, 7, 30),
    );
    const edge = 8_640_000_000_000_000;
    expect(rebuildReview(policy(), scope, [practice(0, edge)], edge)).toEqual({
      ok: false,
      errors: [{ code: "INVALID_TIMESTAMP", field: "dueAtMs" }],
    });
  });
});

describe("eligible-only readiness", () => {
  it("counts qualifying streak sessions and span without using practice or evaluation time", () => {
    const input = withEligibility();
    const early = { ...credit(0, 0), fresh: false };
    const first = credit(2, day);
    const second = credit(3, day + 1);
    const third = credit(4, day + 2, "second");
    const history = [early, practice(1, 1), first, second, third];
    const result = projection(history, 100 * day, input);
    expect(result.candidate).toMatchObject({
      readiness: "developing",
      qualifyingSuccesses: 3,
      distinctSessions: 2,
      firstQualifyingAtMs: day,
      lastQualifyingAtMs: day + 2,
      qualifyingSpanMs: 2,
    });
    expect(projection([first], 100 * day, input).candidate?.readiness).toBe("developing");
    expect(
      projection([first, second, credit(4, 2 * day)], 100 * day, input).candidate?.readiness,
    ).toBe("developing");
    const complete = [...history.slice(0, 4), credit(4, 2 * day, "second")];
    const ready = projection(complete, 100 * day, input);
    expect(ready.candidate?.readiness).toBe("candidate_ready");
    expect(ready.readiness).toBe("developing");
    expect(value(evaluateReadiness(input, scope, concept, complete, 100 * day))).toEqual(
      ready.candidate,
    );
    expect(projection([practice(0, 0)], 0, input).candidate?.readiness).toBe("unknown");
    expect(projection([practice(0, 0)], 0)).not.toHaveProperty("candidate");
    expect(value(evaluateReadiness(policy(), scope, concept, [], 0))).toBeNull();
  });

  it("resets counts, timestamps and distinct sessions; ignores nonqualifying evidence", () => {
    const input = withEligibility();
    const events = [
      credit(0, 0),
      credit(1, day, "second"),
      { ...credit(2, 2 * day), outcome: "fail" },
      credit(3, 3 * day),
    ];
    expect(projection(events, 100 * day, input).candidate).toMatchObject({
      qualifyingSuccesses: 1,
      distinctSessions: 1,
      firstQualifyingAtMs: 3 * day,
      lastQualifyingAtMs: 3 * day,
      qualifyingSpanMs: 0,
    });
    const hinted = { ...credit(2, 2 * day), hints: 1 };
    expect(
      projection([events[0], events[1], hinted], 100 * day, input).candidate?.qualifyingSuccesses,
    ).toBe(2);
    input.eligibility.onNonqualifying = "reset";
    expect(projection([events[0], events[1], hinted], 100 * day, input).candidate).toMatchObject({
      qualifyingSuccesses: 0,
      distinctSessions: 0,
      firstQualifyingAtMs: null,
      lastQualifyingAtMs: null,
      qualifyingSpanMs: 0,
    });
  });

  it("reconciles the whole scope before returning readiness, even without eligibility", () => {
    const invalid = {
      schemaVersion: 1,
      scopeId: scope,
      conceptId: "other",
      eventId: "revocation",
      sequence: 3,
      atMs: 0,
      kind: "credited_decision_revocation",
      supersedesDecisionId: "missing",
      reasonCode: "revoked",
    };
    for (const input of [policy(), withEligibility()]) {
      expect(evaluateReadiness(input, scope, concept, [credit(1, 0), invalid], 0)).toEqual({
        ok: false,
        errors: [{ code: "MISSING_CORRECTION_TARGET", field: "supersedesDecisionId" }],
      });
    }
  });
});

describe("full replay, advance and explanations", () => {
  it("replays correction and deletion effects on both projections", () => {
    const input = withEligibility();
    const root = credit(0, 0);
    const correction = {
      schemaVersion: 1,
      scopeId: scope,
      conceptId: concept,
      eventId: "correction",
      sequence: 1,
      atMs: day,
      kind: "credited_decision_correction",
      supersedesDecisionId: "decision-0",
      replacementDecisionId: "decision-new",
      decisionVersion: 2,
      reasonCode: "private-canary",
      replacement: {
        sessionId: "session",
        outcome: "fail",
        fresh: true,
        hints: 0,
        ladder: 3,
        eligibilityPolicyVersion: "v1",
      },
    };
    const deletion = {
      schemaVersion: 1,
      scopeId: scope,
      conceptId: concept,
      eventId: "deletion",
      sequence: 2,
      atMs: day,
      kind: "review_event_deletion",
      targetEventId: "correction",
    };
    const corrected = value(rebuildReview(input, scope, [root, correction], day));
    expect(corrected.appliedEventIds).toEqual(["correction"]);
    expect(corrected.concepts[0]).toMatchObject({
      advisorySuccesses: 0,
      consecutiveMisses: 1,
      candidate: { readiness: "developing", qualifyingSuccesses: 0 },
    });
    const deleted = value(rebuildReview(input, scope, [deletion, correction, root], day));
    expect(deleted.appliedEventIds).toEqual([]);
    expect(deleted.concepts[0]).toMatchObject({
      scheduleState: "unobserved",
      candidate: { readiness: "unknown" },
    });
    const explanation = value(explainReview(deleted));
    expect(explanation.lifecycleReasons).toEqual([
      { code: "CREDIT_CORRECTION" },
      { code: "EVENT_DELETION" },
    ]);
    expect(JSON.stringify(explanation)).not.toContain("private-canary");
    expect(explainReview({ ...deleted, lifecycleReasons: [{ code: "private-canary" }] }).ok).toBe(
      false,
    );
  });

  it("recomputes both projections after revocation, scope cutoff and late suppressed history", () => {
    const input = withEligibility();
    const now = 6 * day;
    let events: ReviewEvent[] = [
      credit(0, 0),
      credit(2, day, "second"),
      credit(4, 4 * day, "second"),
      practice(5, 5 * day),
    ];
    let result = value(rebuildReview(input, scope, events, now));
    function check(
      ids: string[],
      successes: number,
      state: string,
      qualifying: number,
      readiness: string,
    ) {
      expect(result.appliedEventIds).toEqual(ids);
      expect(result.concepts[0]).toMatchObject({
        advisorySuccesses: successes,
        scheduleState: state,
        candidate: { qualifyingSuccesses: qualifying, readiness },
      });
      expect(value(evaluateReadiness(input, scope, concept, events, now))).toEqual(
        result.concepts[0]?.candidate,
      );
    }
    function append(added: ReviewEvent[]) {
      const next = value(advanceReview(input, scope, result.identity, events, added, now));
      events = [...events, ...added];
      expect(next).toEqual(value(rebuildReview(input, scope, events, now)));
      result = next;
    }
    check(["credit-0", "credit-2", "credit-4", "practice-5"], 4, "reviewing", 3, "candidate_ready");
    append([
      {
        schemaVersion: 1,
        scopeId: scope,
        conceptId: concept,
        eventId: "revocation",
        sequence: 6,
        atMs: now,
        kind: "credited_decision_revocation",
        supersedesDecisionId: "decision-4",
        reasonCode: "revoked",
      },
    ]);
    check(["credit-0", "credit-2", "practice-5"], 3, "reviewing", 2, "developing");
    expect(result.concepts[0]?.dueAtMs).toBe(12 * day);
    append([
      {
        schemaVersion: 1,
        scopeId: scope,
        eventId: "cutoff",
        sequence: 7,
        atMs: now + day,
        kind: "review_scope_deletion",
        throughSequence: 4,
      },
    ]);
    check(["practice-5"], 1, "reviewing", 0, "unknown");
    expect(result.concepts[0]?.dueAtMs).toBe(6 * day);
    append([
      {
        schemaVersion: 1,
        scopeId: scope,
        conceptId: concept,
        eventId: "correction",
        sequence: 8,
        atMs: now,
        kind: "credited_decision_correction",
        supersedesDecisionId: "decision-0",
        replacementDecisionId: "decision-new",
        decisionVersion: 2,
        reasonCode: "corrected",
        replacement: {
          sessionId: "third",
          outcome: "pass",
          fresh: true,
          hints: 0,
          ladder: 3,
          eligibilityPolicyVersion: "v1",
        },
      },
      credit(1, 1, "late"),
    ]);
    check(["practice-5"], 1, "reviewing", 0, "unknown");
    append([
      {
        schemaVersion: 1,
        scopeId: scope,
        conceptId: concept,
        eventId: "deletion",
        sequence: 9,
        atMs: now,
        kind: "review_event_deletion",
        targetEventId: "practice-5",
      },
    ]);
    check([], 0, "unobserved", 0, "unknown");
    expect(result.concepts[0]?.dueAtMs).toBeNull();
    expect(result.controlEventIds).toEqual(["revocation", "cutoff", "correction", "deletion"]);
  });

  it("matches reference replay on permutations, duplicates and a late effective append", () => {
    const input = withEligibility();
    const previous = [credit(0, day), practice(1, 2 * day)];
    const added = [credit(2, 0, "second"), practice(3, 4 * day)];
    const first = value(rebuildReview(input, scope, previous, 2 * day));
    const expected = value(rebuildReview(input, scope, [...previous, ...added], 4 * day));
    expect(value(advanceReview(input, scope, first.identity, previous, added, 4 * day))).toEqual(
      expected,
    );
    expect(
      value(rebuildReview(input, scope, [...added, ...previous, ...previous], 4 * day)),
    ).toEqual(expected);
    expect(Object.isFrozen(expected.concepts)).toBe(true);
    expect(Object.isFrozen(expected.concepts[0]?.reasons)).toBe(true);
  });

  it("refuses mismatched identity, prefix, backward time and opaque snapshots", () => {
    const input = policy();
    const previous = [practice(0, 0)];
    const first = value(rebuildReview(input, scope, previous, day));
    for (const [identity, prefix, clock] of [
      [first, previous, day],
      [first.identity, [], day],
      [{ ...first.identity, schemaVersion: 2 }, previous, day],
      [{ ...first.identity, algorithmVersion: "2" }, previous, day],
      [{ ...first.identity, scopeId: "other" }, previous, day],
      [{ ...first.identity, watermark: "[]" }, previous, day],
      [first.identity, undefined, day],
      [first.identity, previous, 0],
    ] as const) {
      const result = advanceReview(input, scope, identity, prefix, [], clock);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errors[0]?.code).toBe("REBUILD_REQUIRED");
      }
    }
    expect(advanceReview(policy([2]), scope, first.identity, previous, [], day).ok).toBe(false);
    expect(advanceReview(input, scope, first.identity, previous, Array(20_000), day)).toEqual({
      ok: false,
      errors: [{ code: "RESOURCE_LIMIT_EXCEEDED", field: "events", limit: 20_000 }],
    });
  });
});

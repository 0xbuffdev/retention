import { describe, expect, it } from "vitest";
import { explainReview, rebuildReview } from "../../src/index";
import { elapsedPolicy, localPolicy } from "../fixtures/policy";

function fixture() {
  const policy = {
    ...elapsedPolicy(),
    eligibility: {
      eligibilityPolicyVersion: "v1",
      minSuccesses: 1,
      minSessions: 1,
      minSpanMs: 0,
      requireFresh: true,
      maxHints: 0,
      minLadder: 0,
      onFailure: "reset",
      onNonqualifying: "ignore",
    },
  };
  const result = rebuildReview(
    policy,
    "scope",
    [
      {
        schemaVersion: 1,
        scopeId: "scope",
        conceptId: "concept",
        eventId: "credit",
        sequence: 0,
        atMs: 0,
        kind: "eligible_credited_retrieval",
        sessionId: "session",
        outcome: "pass",
        fresh: true,
        hints: 0,
        ladder: 1,
        eligibilityPolicyVersion: "v1",
        creditDecisionId: "decision",
        decisionVersion: 1,
      },
    ],
    0,
  );
  if (!result.ok || !result.value.concepts[0]?.candidate) {
    throw new Error("fixture must rebuild");
  }
  return {
    result: result.value,
    concept: result.value.concepts[0],
    candidate: result.value.concepts[0].candidate,
  };
}

describe("public explanation validation", () => {
  it("accepts immutable and serialized replay values including long canonical identities", () => {
    const { result } = fixture();
    expect(result.identity.policyIdentity.length).toBeGreaterThan(256);
    expect(result.identity.watermark.length).toBeGreaterThan(256);
    const explanation = explainReview(result);
    expect(explanation.ok).toBe(true);
    expect(explainReview(JSON.parse(JSON.stringify(result)))).toEqual(explanation);
    const calendar = rebuildReview(localPolicy(), "scope", [], 0);
    if (!calendar.ok) {
      throw new Error("fixture must rebuild");
    }
    expect(explainReview(calendar.value).ok).toBe(true);
  });

  it("rejects malformed identities, event ID arrays and concept arrays", () => {
    const { result } = fixture();
    const identity = result.identity;
    const cases = [
      { identity: null, appliedEventIds: false, controlEventIds: 42, concepts: [] },
      { identity: { ...identity, schemaVersion: 2 } },
      { identity: { ...identity, algorithmVersion: "2" } },
      { identity: { ...identity, scopeId: "invalid id" } },
      { identity: { ...identity, evaluatedAtMs: Number.NaN } },
      { identity: { ...identity, policyIdentity: false } },
      { identity: { ...identity, policyIdentity: "private-canary" } },
      { identity: { ...identity, policyIdentity: "x".repeat(1_000_000) } },
      { identity: { ...identity, watermark: null } },
      { identity: { ...identity, watermark: "x".repeat(35_000_000) } },
      { identity: { ...identity, unknown: "private-canary" } },
      { appliedEventIds: false },
      { appliedEventIds: ["x".repeat(129)] },
      { appliedEventIds: ["credit", "credit"] },
      { controlEventIds: 42 },
      { controlEventIds: new Array(10_001) },
      { concepts: new Array(1001) },
      { concepts: [result.concepts[0], result.concepts[0]] },
    ];
    for (const fields of cases) {
      const invalid = explainReview({ ...result, ...fields });
      expect(invalid.ok).toBe(false);
      expect(JSON.stringify(invalid)).not.toContain("private-canary");
    }
  });

  it("rejects malformed practice and candidate scalar values", () => {
    const { result, concept, candidate } = fixture();
    for (const fields of [
      { conceptId: "invalid id" },
      { scheduleState: "bogus" },
      { stageIndex: 64 },
      { dueAtMs: Number.NaN },
      { lastSeenAtMs: 1 },
      { consecutiveMisses: -1 },
      { advisorySuccesses: 10_001 },
      { needsSupport: 1 },
      { recommendationKind: "bogus" },
      { readiness: "candidate_ready" },
      { candidate: undefined },
      { unknown: "private-canary" },
    ]) {
      expect(explainReview({ ...result, concepts: [{ ...concept, ...fields }] }).ok).toBe(false);
    }
    for (const fields of [
      { readiness: "review_ready" },
      { qualifyingSuccesses: 0.5 },
      { distinctSessions: 2 },
      { firstQualifyingAtMs: Number.POSITIVE_INFINITY },
      { lastQualifyingAtMs: 1 },
      { qualifyingSpanMs: -1 },
      { qualifyingSpanMs: 1 },
      { reasons: [{ code: "QUALIFYING_SUCCESS", value: 10_001 }] },
    ]) {
      const projection = { ...concept, candidate: { ...candidate, ...fields } };
      expect(explainReview({ ...result, concepts: [projection] }).ok).toBe(false);
    }
  });

  it("refuses nested accessors, hidden fields and sparse arrays without executing getters", () => {
    const { result, concept, candidate } = fixture();
    let calls = 0;
    function getter() {
      calls += 1;
      return 0;
    }
    const identity = Object.defineProperty({ ...result.identity }, "evaluatedAtMs", {
      enumerable: true,
      get: getter,
    });
    const ids = Object.defineProperty(["credit"], "0", { enumerable: true, get: getter });
    const practice = Object.defineProperty({ ...concept }, "dueAtMs", {
      enumerable: true,
      get: getter,
    });
    const credit = Object.defineProperty({ ...candidate }, "hidden", { get: getter });
    for (const fields of [
      { identity },
      { appliedEventIds: ids },
      { appliedEventIds: new Array(1) },
      { concepts: [practice] },
      { concepts: [{ ...concept, candidate: credit }] },
      { concepts: [{ ...concept, [Symbol("hidden")]: true }] },
    ]) {
      expect(explainReview({ ...result, ...fields }).ok).toBe(false);
    }
    expect(calls).toBe(0);
  });
});

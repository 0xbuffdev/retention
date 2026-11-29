import { describe, expect, expectTypeOf, it } from "vitest";
import type { EligibleCreditedRetrieval, PracticeObservation } from "../../src/contracts/events";
import { policyIdentity } from "../../src/events/identity";
import { type EligibilityPolicy, validateEvents, validatePolicy } from "../../src/index";
import { classifyQualification, isEligibleObservation } from "../../src/readiness/qualification";
import { reconcile } from "../../src/replay/reconcile";
import { elapsedPolicy } from "../fixtures/policy";

function eligibility(): EligibilityPolicy {
  return {
    eligibilityPolicyVersion: "eligible-v1",
    minSuccesses: 3,
    minSessions: 2,
    minSpanMs: 86_400_000,
    requireFresh: true,
    maxHints: 1,
    minLadder: 3,
    onFailure: "reset",
    onNonqualifying: "ignore",
  };
}

function credited(): EligibleCreditedRetrieval {
  return {
    schemaVersion: 1,
    scopeId: "scope",
    conceptId: "concept",
    eventId: "credited",
    sequence: 1,
    atMs: 10,
    kind: "eligible_credited_retrieval",
    sessionId: "session",
    outcome: "pass",
    fresh: true,
    hints: 1,
    ladder: 3,
    creditDecisionId: "decision",
    decisionVersion: 1,
    eligibilityPolicyVersion: "eligible-v1",
  };
}

describe("eligibility policy", () => {
  it("normalizes optional eligibility and priority together without mutating input", () => {
    const evidencePolicy = { ...eligibility(), minSpanMs: -0, maxHints: -0, minLadder: -0 };
    const input = {
      ...elapsedPolicy(),
      eligibility: evidencePolicy,
      priority: { overdue: 1, support: 0, relation: 0, stage: 0 },
    };
    const result = validatePolicy(input);
    if (!result.ok || !result.value.eligibility) {
      throw new Error("fixture must validate");
    }
    expect(result.value.eligibility).toEqual({
      ...evidencePolicy,
      minSpanMs: 0,
      maxHints: 0,
      minLadder: 0,
    });
    expect(Object.isFrozen(result.value.eligibility)).toBe(true);
    expect(result.value.eligibility).not.toBe(evidencePolicy);
    expect(result.value.priority).toEqual(input.priority);
    evidencePolicy.minSpanMs = 100;
    expect(result.value.eligibility.minSpanMs).toBe(0);
  });

  it.each([
    { minSuccesses: 1, minSessions: 1, minSpanMs: 0, maxHints: 0, minLadder: 0 },
    {
      minSuccesses: 1000,
      minSessions: 1000,
      minSpanMs: Number.MAX_SAFE_INTEGER,
      maxHints: 1000,
      minLadder: 1000,
    },
  ])("accepts threshold boundaries %j", (fields) => {
    expect(
      validatePolicy({ ...elapsedPolicy(), eligibility: { ...eligibility(), ...fields } }).ok,
    ).toBe(true);
  });

  it.each([
    ["eligibilityPolicyVersion", ""],
    ["eligibilityPolicyVersion", "invalid version"],
    ["eligibilityPolicyVersion", "x".repeat(129)],
    ["minSuccesses", 0],
    ["minSuccesses", 1001],
    ["minSuccesses", 1.5],
    ["minSessions", 0],
    ["minSessions", 4],
    ["minSessions", 1.5],
    ["minSpanMs", -1],
    ["minSpanMs", Number.MAX_SAFE_INTEGER + 1],
    ["minSpanMs", Infinity],
    ["minSpanMs", 0.5],
    ["requireFresh", "true"],
    ["maxHints", -1],
    ["maxHints", 1001],
    ["maxHints", NaN],
    ["minLadder", -1],
    ["minLadder", 1001],
    ["minLadder", 0.5],
    ["onFailure", "restart"],
    ["onNonqualifying", "keep"],
  ])("rejects invalid %s: %j", (field, value) => {
    expect(
      validatePolicy({
        ...elapsedPolicy(),
        eligibility: { ...eligibility(), [field]: value },
      }),
    ).toEqual({ ok: false, errors: [{ code: "INVALID_POLICY", field }] });
  });

  it("rejects missing fields, unknown fields and non-data shapes without reading getters", () => {
    const valid = eligibility();
    let calls = 0;
    const accessor = Object.defineProperty({ ...valid }, "minSuccesses", {
      enumerable: true,
      get() {
        calls += 1;
        return 3;
      },
    });
    const outerAccessor = Object.defineProperty(elapsedPolicy(), "eligibility", {
      enumerable: true,
      get() {
        calls += 1;
        return valid;
      },
    });
    const hidden = Object.defineProperty({ ...valid }, "hidden", { value: "private-payload" });
    const incomplete = Object.fromEntries(
      Object.entries(valid).filter(([key]) => key !== "onFailure"),
    );
    for (const input of [
      undefined,
      null,
      [],
      {},
      incomplete,
      accessor,
      hidden,
      Object.create(valid),
      { ...valid, [Symbol("hidden")]: true },
      { ...valid, modelClaim: "private-payload" },
    ]) {
      expect(validatePolicy({ ...elapsedPolicy(), eligibility: input })).toEqual({
        ok: false,
        errors: [{ code: "INVALID_POLICY", field: "eligibility" }],
      });
    }
    expect(validatePolicy(outerAccessor).ok).toBe(false);
    expect(calls).toBe(0);
  });

  it("includes all eligibility fields in canonical policy identity", () => {
    const input = elapsedPolicy();
    const first = validatePolicy({ ...input, eligibility: eligibility() });
    const reordered = validatePolicy({
      ...input,
      eligibility: Object.fromEntries(Object.entries(eligibility()).reverse()),
    });
    const changed = validatePolicy({
      ...input,
      eligibility: { ...eligibility(), minSessions: 1 },
    });
    const absent = validatePolicy(input);
    if (!first.ok || !reordered.ok || !changed.ok || !absent.ok) {
      throw new Error("fixtures must validate");
    }
    expect(policyIdentity(first.value)).toBe(policyIdentity(reordered.value));
    expect(policyIdentity(first.value)).not.toBe(policyIdentity(changed.value));
    expect(policyIdentity(first.value)).not.toBe(policyIdentity(absent.value));
  });
});

describe("eligible-only qualification", () => {
  it("accepts inclusive metadata thresholds and optional freshness", () => {
    const policy = eligibility();
    expect(classifyQualification(policy, credited())).toBe("qualifying");
    expect(
      classifyQualification(
        { ...policy, requireFresh: false },
        { ...credited(), fresh: false, hints: 0, ladder: 4 },
      ),
    ).toBe("qualifying");
  });

  it.each(["reset", "ignore"] as const)("classifies nonqualifying evidence as %s", (action) => {
    const policy = { ...eligibility(), onNonqualifying: action };
    for (const observation of [
      { ...credited(), fresh: false },
      { ...credited(), hints: 2 },
      { ...credited(), ladder: 2 },
      { ...credited(), eligibilityPolicyVersion: "other" },
      { ...credited(), eligibilityPolicyVersion: "other", outcome: "fail" as const },
    ]) {
      expect(classifyQualification(policy, observation)).toBe(action);
    }
  });

  it.each(["reset", "ignore"] as const)("classifies matching failures as %s", (action) => {
    const policy = {
      ...eligibility(),
      onFailure: action,
      onNonqualifying: action === "reset" ? ("ignore" as const) : ("reset" as const),
    };
    expect(
      classifyQualification(policy, {
        ...credited(),
        outcome: "fail",
        fresh: false,
        hints: 1000,
        ladder: 0,
      }),
    ).toBe(action);
  });

  it("keeps practice outside the typed credited stream even with qualifying metadata", () => {
    expectTypeOf<PracticeObservation>().not.toMatchTypeOf<
      Parameters<typeof classifyQualification>[1]
    >();
    const practice: PracticeObservation = {
      schemaVersion: 1,
      scopeId: "scope",
      conceptId: "concept",
      eventId: "practice",
      sequence: 0,
      atMs: 0,
      kind: "practice_observation",
      sessionId: "practice-session",
      outcome: "pass",
      fresh: true,
      hints: 0,
      ladder: 1000,
    };
    const result = reconcile("scope", [practice, credited()], 10);
    if (!result.ok) {
      throw new Error("fixture must reconcile");
    }
    expect(result.value.observations.filter(isEligibleObservation)).toEqual([credited()]);
    expect(isEligibleObservation(practice)).toBe(false);
    expect(
      validateEvents("scope", [{ ...practice, eligibilityPolicyVersion: "eligible-v1" }]).ok,
    ).toBe(false);
    expect(validateEvents("scope", [{ ...practice, modelClaim: "credited" }]).ok).toBe(false);
    expect(validateEvents("scope", [{ ...credited(), fresh: undefined }]).ok).toBe(false);
  });

  it("uses surviving corrected evidence rather than the superseded root", () => {
    const root = credited();
    const result = reconcile(
      "scope",
      [
        root,
        {
          schemaVersion: 1,
          scopeId: "scope",
          conceptId: "concept",
          eventId: "correction",
          sequence: 2,
          atMs: 20,
          kind: "credited_decision_correction",
          supersedesDecisionId: "decision",
          replacementDecisionId: "decision-2",
          decisionVersion: 2,
          reasonCode: "corrected",
          replacement: {
            sessionId: "session",
            outcome: "pass",
            fresh: false,
            hints: 1,
            ladder: 3,
            eligibilityPolicyVersion: "eligible-v1",
          },
        },
      ],
      20,
    );
    if (!result.ok) {
      throw new Error("fixture must reconcile");
    }
    const active = result.value.observations.filter(isEligibleObservation);
    expect(active.map((event) => event.eventId)).toEqual(["correction"]);
    expect(active.map((event) => classifyQualification(eligibility(), event))).toEqual(["ignore"]);
  });
});

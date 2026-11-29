import { describe, expect, it } from "vitest";
import { eventIdentity } from "../../src/events/identity";
import { type ReviewEvent, validateEvents } from "../../src/index";

const practice = {
  schemaVersion: 1,
  scopeId: "scope",
  eventId: "event-1",
  sequence: 1,
  atMs: 0,
  conceptId: "concept",
  kind: "practice_observation",
  sessionId: "session",
  outcome: "not_observed",
} as const;

const evidence = {
  sessionId: "session",
  outcome: "pass",
  fresh: true,
  hints: 0,
  ladder: 1000,
  eligibilityPolicyVersion: "v1",
} as const;

const root = {
  schemaVersion: 1,
  scopeId: "scope",
  eventId: "event-2",
  sequence: 2,
  atMs: 1,
  conceptId: "concept",
  kind: "eligible_credited_retrieval",
  creditDecisionId: "decision-1",
  decisionVersion: 1,
  ...evidence,
} as const;

const correction = {
  schemaVersion: 1,
  scopeId: "scope",
  eventId: "event-3",
  sequence: 3,
  atMs: 2,
  conceptId: "concept",
  kind: "credited_decision_correction",
  supersedesDecisionId: "decision-1",
  replacementDecisionId: "decision-2",
  decisionVersion: 2,
  replacement: evidence,
  reasonCode: "corrected",
} as const;

const revocation = {
  schemaVersion: 1,
  scopeId: "scope",
  eventId: "event-4",
  sequence: 4,
  atMs: 3,
  conceptId: "concept",
  kind: "credited_decision_revocation",
  supersedesDecisionId: "decision-2",
  reasonCode: "revoked",
} as const;

const deletion = {
  schemaVersion: 1,
  scopeId: "scope",
  eventId: "event-5",
  sequence: 5,
  atMs: 4,
  conceptId: "concept",
  kind: "review_event_deletion",
  targetEventId: "event-8",
} as const;

const scopeDeletion = {
  schemaVersion: 1,
  scopeId: "scope",
  eventId: "event-6",
  sequence: 6,
  atMs: 5,
  kind: "review_scope_deletion",
  throughSequence: 5,
} as const;

const fixtures: readonly ReviewEvent[] = [
  practice,
  root,
  correction,
  revocation,
  deletion,
  scopeDeletion,
];

describe("validateEvents", () => {
  it("validates all six variants without reconciling or authenticating history", () => {
    const result = validateEvents("scope", fixtures);
    expect(result).toEqual({ ok: true, value: fixtures });
    expect(validateEvents("scope", [correction, deletion, revocation]).ok).toBe(true);
    expect(validateEvents("scope", [])).toEqual({ ok: true, value: [] });
  });

  it("copies and freezes validated records and nested replacement data", () => {
    const input = { ...correction, replacement: { ...evidence } };
    const result = validateEvents("scope", [input]);
    if (!result.ok) {
      throw new Error("Expected a valid correction");
    }
    expect(Object.isFrozen(result.value)).toBe(true);
    const validated = result.value[0];
    if (validated?.kind !== "credited_decision_correction") {
      throw new Error("Expected a correction");
    }
    expect(Object.isFrozen(validated)).toBe(true);
    expect(Object.isFrozen(validated.replacement)).toBe(true);
    expect(validated.replacement).not.toBe(input.replacement);
    expect(Object.isFrozen(input)).toBe(false);
    expect(Object.isFrozen(input.replacement)).toBe(false);
  });

  it("normalizes negative zero and preserves optional practice fields", () => {
    const result = validateEvents("scope", [
      { ...practice, sequence: -0, atMs: -0, hints: -0, fresh: false, ladder: 1000 },
    ]);
    expect(result).toEqual({
      ok: true,
      value: [{ ...practice, sequence: 0, atMs: 0, hints: 0, fresh: false, ladder: 1000 }],
    });
  });

  it("canonicalizes key order, including nested replacement fields", () => {
    const reversed: Record<string, unknown> = Object.fromEntries(
      Object.entries(correction).reverse(),
    );
    reversed.replacement = Object.fromEntries(Object.entries(evidence).reverse());
    expect(validateEvents("scope", [correction, reversed, practice])).toEqual({
      ok: true,
      value: [correction, practice],
    });
    expect(eventIdentity(practice)).toBe(
      '{"atMs":0,"conceptId":"concept","eventId":"event-1","kind":"practice_observation","outcome":"not_observed","schemaVersion":1,"scopeId":"scope","sequence":1,"sessionId":"session"}',
    );
  });

  it("distinguishes conflicting identities and sequences from identical duplicates", () => {
    expect(validateEvents("scope", [practice, { ...practice, outcome: "pass" }])).toEqual({
      ok: false,
      errors: [{ code: "EVENT_ID_CONFLICT", field: "eventId" }],
    });
    expect(validateEvents("scope", [practice, { ...practice, eventId: "another" }])).toEqual({
      ok: false,
      errors: [{ code: "SEQUENCE_CONFLICT", field: "sequence" }],
    });
    expect(validateEvents("scope", [practice, { ...practice, hints: 0 }]).ok).toBe(false);
  });

  it("rejects cross-scope entries and unsupported versions", () => {
    expect(validateEvents("other", [practice])).toEqual({
      ok: false,
      errors: [{ code: "SCOPE_MISMATCH", field: "scopeId" }],
    });
    expect(validateEvents("scope", [{ ...root, schemaVersion: 2 }])).toEqual({
      ok: false,
      errors: [{ code: "UNSUPPORTED_VERSION", field: "schemaVersion" }],
    });
  });

  it.each([
    { ...practice, fresh: undefined },
    { ...practice, fresh: 1 },
    { ...practice, hints: -1 },
    { ...practice, ladder: 1001 },
    { ...practice, outcome: "partial" },
    { ...practice, creditDecisionId: "forged" },
    { ...practice, eventId: "a".repeat(129) },
    { ...practice, sessionId: "bad id" },
    { ...practice, sequence: Number.MAX_SAFE_INTEGER + 1 },
    { ...practice, sequence: -1 },
    { ...practice, atMs: 8_640_000_000_000_001 },
    { ...practice, atMs: 0.5 },
    { ...root, outcome: "not_observed" },
    { ...root, fresh: undefined },
    { ...root, decisionVersion: 2 },
    { ...correction, decisionVersion: 1 },
    { ...correction, replacementDecisionId: "decision-1" },
    { ...correction, replacement: { outcome: "pass" } },
    { ...correction, replacement: { ...evidence, atMs: 1 } },
    { ...correction, sessionId: "fictitious" },
    { ...revocation, outcome: "pass" },
    { ...revocation, reasonCode: "x".repeat(257) },
    { ...deletion, targetEventId: "" },
    { ...scopeDeletion, throughSequence: 6 },
    { ...scopeDeletion, conceptId: "concept" },
  ])("rejects malformed records", (event) => {
    expect(validateEvents("scope", [event]).ok).toBe(false);
  });

  it("refuses exotic, inherited, accessor, hidden and symbol-bearing records", () => {
    const getter = {
      ...practice,
      get sessionId() {
        throw new Error("must not read");
      },
    };
    const kindGetter = {
      ...practice,
      get kind() {
        throw new Error("must not dispatch");
      },
    };
    const hidden = Object.defineProperty({ ...practice }, "hidden", { value: true });
    const symbol = { ...practice, [Symbol("private")]: true };
    for (const invalid of [getter, kindGetter, hidden, symbol, Object.create(practice)]) {
      expect(validateEvents("scope", [invalid]).ok).toBe(false);
    }
    expect(validateEvents("scope", new Array(1)).ok).toBe(false);
    const arrayGetter = Object.defineProperty([practice], "0", {
      get() {
        throw new Error("must not read array entry");
      },
    });
    expect(validateEvents("scope", arrayGetter).ok).toBe(false);
  });

  it("checks raw, distinct, concept and aggregate string ceilings", () => {
    const raw = Array.from({ length: 20_000 }, () => practice);
    expect(validateEvents("scope", raw)).toEqual({ ok: true, value: [practice] });
    expect(validateEvents("scope", [...raw, practice])).toEqual({
      ok: false,
      errors: [{ code: "RESOURCE_LIMIT_EXCEEDED", field: "events", limit: 20_000 }],
    });

    const distinct = Array.from({ length: 10_001 }, (_, sequence) => ({
      ...practice,
      sequence,
      eventId: `event-${sequence}`,
    }));
    expect(validateEvents("scope", distinct.slice(0, 10_000)).ok).toBe(true);
    expect(validateEvents("scope", distinct)).toEqual({
      ok: false,
      errors: [{ code: "RESOURCE_LIMIT_EXCEEDED", field: "events", limit: 10_000 }],
    });

    const concepts = distinct.slice(0, 1001).map((event) => ({
      ...event,
      conceptId: event.eventId,
    }));
    expect(validateEvents("scope", concepts.slice(0, 1000)).ok).toBe(true);
    expect(validateEvents("scope", concepts)).toEqual({
      ok: false,
      errors: [{ code: "RESOURCE_LIMIT_EXCEEDED", field: "conceptId", limit: 1000 }],
    });

    const wide = { ...practice, eventId: "a".repeat(128), sessionId: "b".repeat(128) };
    expect(
      validateEvents(
        "scope",
        Array.from({ length: 20_000 }, () => wide),
      ),
    ).toEqual({
      ok: false,
      errors: [{ code: "RESOURCE_LIMIT_EXCEEDED", field: "events", limit: 4_000_000 }],
    });
  });

  it("does not echo invalid fields or private payloads in diagnostics", () => {
    const secret = "PRIVATE-LEARNER-CANARY";
    const result = validateEvents("scope", [{ ...practice, [secret]: secret }]);
    expect(result).toEqual({ ok: false, errors: [{ code: "INVALID_EVENT", field: "events" }] });
    expect(JSON.stringify(result)).not.toContain(secret);
  });
});

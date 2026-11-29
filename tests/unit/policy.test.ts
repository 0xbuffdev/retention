import { describe, expect, it, vi } from "vitest";
import { canonicalJson, policyIdentity } from "../../src/events/identity";
import { validatePolicy } from "../../src/index";
import { calendarProfile, elapsedPolicy, localPolicy } from "../fixtures/policy";

describe("policy validation", () => {
  it("preserves interval order, creates a detached frozen copy and invents no defaults", () => {
    const input = elapsedPolicy();
    const result = validatePolicy(input);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      throw new Error("fixture must validate");
    }
    expect(result.value).toEqual(input);
    expect(Object.isFrozen(result.value.scheduling.intervalsDays)).toBe(true);
    input.scheduling.intervalsDays.reverse();
    expect(result.value.scheduling.intervalsDays).toEqual([3, 1, 7]);
    expect(Object.hasOwn(result.value, "priority")).toBe(false);
    expect(Object.hasOwn(result.value, "eligibility")).toBe(false);
  });

  it.each([
    { intervalsDays: [] },
    { intervalsDays: [0] },
    { intervalsDays: [-1] },
    { intervalsDays: [0.5] },
    { intervalsDays: [3651] },
    { intervalsDays: [NaN] },
    { intervalsDays: [Infinity] },
    { intervalsDays: [Number.MAX_SAFE_INTEGER] },
    { intervalsDays: Array(65).fill(1) },
  ])("rejects malformed intervals %j", ({ intervalsDays }) => {
    const input = elapsedPolicy();
    expect(
      validatePolicy({ ...input, scheduling: { ...input.scheduling, intervalsDays } }),
    ).toEqual({
      ok: false,
      errors: [{ code: "INVALID_POLICY", field: "intervalsDays" }],
    });
  });

  it("rejects versions, unknown fields, malformed eligibility and absent required fields", () => {
    const input = elapsedPolicy();
    expect(validatePolicy({ ...input, schemaVersion: 2 })).toEqual({
      ok: false,
      errors: [{ code: "UNSUPPORTED_VERSION", field: "policy" }],
    });
    expect(validatePolicy({ ...input, algorithmVersion: "2" }).ok).toBe(false);
    expect(validatePolicy({ ...input, secret: "private-payload" })).toEqual({
      ok: false,
      errors: [{ code: "INVALID_POLICY", field: "policy" }],
    });
    expect(validatePolicy({ ...input, eligibility: {} }).ok).toBe(false);
    expect(validatePolicy({ ...input, policyId: "invalid id" }).ok).toBe(false);
    expect(validatePolicy({ ...input, policyVersion: undefined }).ok).toBe(false);
    expect(validatePolicy({ ...input, priority: undefined }).ok).toBe(false);
  });

  it("normalizes negative zero in weights and rejects out-of-range or partial weights", () => {
    const input = elapsedPolicy();
    const result = validatePolicy({
      ...input,
      priority: { overdue: -0, support: 1000, relation: 0, stage: 1 },
    });
    expect(result.ok && Object.is(result.value.priority?.overdue, 0)).toBe(true);
    expect(
      validatePolicy({ ...input, priority: { overdue: 1001, support: 0, relation: 0, stage: 0 } })
        .ok,
    ).toBe(false);
    expect(validatePolicy({ ...input, priority: { overdue: 1 } }).ok).toBe(false);
  });

  it("does not invoke accessors and rejects exotic, inherited, sparse and extended data", () => {
    const input = elapsedPolicy();
    let calls = 0;
    const accessor = Object.defineProperty({ ...input }, "scheduling", {
      enumerable: true,
      get() {
        calls += 1;
        return input.scheduling;
      },
    });
    expect(validatePolicy(accessor).ok).toBe(false);
    expect(calls).toBe(0);
    expect(validatePolicy(Object.create(input)).ok).toBe(false);
    expect(validatePolicy(new Map()).ok).toBe(false);
    expect(validatePolicy({ ...input, [Symbol("hidden")]: true }).ok).toBe(false);
    const intervalsDays = [1, 2];
    Object.defineProperty(intervalsDays, "1", {
      get() {
        calls += 1;
        return 2;
      },
    });
    expect(
      validatePolicy({ ...input, scheduling: { ...input.scheduling, intervalsDays } }).ok,
    ).toBe(false);
    expect(calls).toBe(0);
    expect(
      validatePolicy({ ...input, scheduling: { ...input.scheduling, intervalsDays: Array(2) } }).ok,
    ).toBe(false);
    expect(
      validatePolicy({
        ...input,
        scheduling: { ...input.scheduling, intervalsDays: Object.assign([1], { extra: true }) },
      }).ok,
    ).toBe(false);
  });

  it("rejects wide records and extended arrays before explicit full-key reflection", () => {
    const input = elapsedPolicy();
    const extra: Record<string, string> = {};
    for (let index = 0; index < 10_000; index += 1) {
      extra[`unknown${index}`] = "private-payload";
    }
    const wide = { ...input, ...extra };
    const extended = Object.assign([1], extra);
    const nested = { ...input, scheduling: { ...input.scheduling, intervalsDays: extended } };
    const ownKeys = vi.spyOn(Reflect, "ownKeys");
    try {
      const recordResult = validatePolicy(wide);
      const arrayResult = validatePolicy(nested);
      const reflectedWide = ownKeys.mock.calls.some(([target]) => target === wide);
      const reflectedExtended = ownKeys.mock.calls.some(([target]) => target === extended);
      expect(recordResult).toEqual({
        ok: false,
        errors: [{ code: "INVALID_POLICY", field: "policy" }],
      });
      expect(arrayResult).toEqual({
        ok: false,
        errors: [{ code: "INVALID_POLICY", field: "intervalsDays" }],
      });
      expect(reflectedWide).toBe(false);
      expect(reflectedExtended).toBe(false);
    } finally {
      ownKeys.mockRestore();
    }
  });

  it("still rejects hidden and symbol properties without invoking accessors", () => {
    const input = elapsedPolicy();
    let calls = 0;
    const hidden = {
      get() {
        calls += 1;
        return "private-payload";
      },
    };
    for (const key of ["hidden", Symbol("hidden")]) {
      const record = Object.defineProperty({ ...input }, key, hidden);
      const intervalsDays = Object.defineProperty([1], key, hidden);
      expect(validatePolicy(record).ok).toBe(false);
      expect(
        validatePolicy({ ...input, scheduling: { ...input.scheduling, intervalsDays } }).ok,
      ).toBe(false);
    }
    expect(calls).toBe(0);
  });

  it.each([1, 3650])("accepts day interval boundary %i in every scheduling field", (days) => {
    const input = elapsedPolicy();
    const scheduling = {
      ...input.scheduling,
      intervalsDays: [days],
      retryDays: days,
      maintenanceDays: days,
    };
    expect(validatePolicy({ ...input, scheduling }).ok).toBe(true);
  });

  it.each([0, 3651, "1"])("rejects invalid day interval %j in retry and maintenance", (days) => {
    const input = elapsedPolicy();
    expect(
      validatePolicy({ ...input, scheduling: { ...input.scheduling, retryDays: days } }).ok,
    ).toBe(false);
    expect(
      validatePolicy({ ...input, scheduling: { ...input.scheduling, maintenanceDays: days } }).ok,
    ).toBe(false);
  });

  it("rejects invalid calendar profile shape, ordering, offsets and limits", () => {
    const profile = calendarProfile();
    expect(validatePolicy(localPolicy()).ok).toBe(true);
    expect(
      validatePolicy(localPolicy({ ...profile, transitions: [...profile.transitions].reverse() }))
        .ok,
    ).toBe(false);
    expect(validatePolicy(localPolicy({ ...profile, initialOffsetMinutes: 1441 })).ok).toBe(false);
    expect(
      validatePolicy(localPolicy({ ...profile, coverageEndMs: profile.coverageStartMs })).ok,
    ).toBe(false);
    expect(
      validatePolicy(
        localPolicy({
          ...profile,
          transitions: [{ atMs: profile.coverageStartMs, offsetMinutes: 0 }],
        }),
      ).ok,
    ).toBe(false);
    expect(
      validatePolicy(localPolicy({ ...profile, transitions: Array(4097).fill(null) })),
    ).toEqual({
      ok: false,
      errors: [{ code: "RESOURCE_LIMIT_EXCEEDED", field: "transitions", limit: 4096 }],
    });
  });

  it("refuses calendar fields in elapsed mode and requires them in local mode", () => {
    const input = elapsedPolicy();
    expect(
      validatePolicy({
        ...input,
        scheduling: { ...input.scheduling, calendarProfile: calendarProfile() },
      }).ok,
    ).toBe(false);
    expect(
      validatePolicy({
        ...input,
        scheduling: { ...input.scheduling, dateArithmetic: "local_calendar_days" },
      }).ok,
    ).toBe(false);
  });
});

describe("canonical identity", () => {
  it("encodes key order, negative zero, escaping and array order deterministically", () => {
    expect(canonicalJson({ z: [2, 1], a: -0, b: 'a"b' })).toBe(
      JSON.stringify({ a: 0, b: 'a"b', z: [2, 1] }),
    );
    expect(canonicalJson({ "2": 2, "10": 10 })).toBe('{"10":10,"2":2}');
  });

  it("distinguishes changed policy content even under the same version", () => {
    const input = elapsedPolicy();
    const first = validatePolicy(input);
    const reordered = validatePolicy(Object.fromEntries(Object.entries(input).reverse()));
    const changed = validatePolicy({
      ...input,
      scheduling: { ...input.scheduling, intervalsDays: [1, 3, 7] },
    });
    if (!first.ok || !reordered.ok || !changed.ok) {
      throw new Error("fixtures must validate");
    }
    expect(policyIdentity(first.value)).toBe(policyIdentity(reordered.value));
    expect(policyIdentity(first.value)).not.toBe(policyIdentity(changed.value));
  });
});

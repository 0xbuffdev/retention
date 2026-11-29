import { describe, expect, it } from "vitest";
import type {
  ConceptProjection,
  ConceptRelation,
  PracticeObservation,
  Result,
} from "../../src/index";
import { rebuildReview, scheduleDue } from "../../src/index";
import { elapsedPolicy } from "../fixtures/policy";

const day = 86_400_000;
const scope = "scope";
const now = 10 * day;

function value<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(JSON.stringify(result.errors));
  }
  return result.value;
}

function practice(
  sequence: number,
  conceptId: string,
  atMs: number,
  outcome: PracticeObservation["outcome"] = "pass",
): PracticeObservation {
  return {
    schemaVersion: 1,
    scopeId: scope,
    eventId: `event-${sequence}`,
    sequence,
    atMs,
    conceptId,
    sessionId: "session",
    kind: "practice_observation",
    outcome,
  };
}

function policy() {
  return { ...elapsedPolicy(), priority: { overdue: 2, support: 20, relation: 5, stage: 3 } };
}

function history() {
  return [
    practice(0, "A", 0),
    practice(1, "b", 2 * day),
    practice(2, "C", 0, "fail"),
    practice(3, "C", day, "fail"),
    practice(4, "future", now),
    practice(5, "unseen", 0, "not_observed"),
  ];
}

function edge(
  kind: ConceptRelation["kind"],
  fromConceptId: string,
  toConceptId: string,
): ConceptRelation {
  return { kind, fromConceptId, toConceptId };
}

describe("due ranking", () => {
  it("computes independent scores, directional relations, and fixed reasons", () => {
    const input = policy();
    const review = value(rebuildReview(input, scope, history(), now));
    const relations = [
      edge("prerequisite", "A", "b"),
      edge("confusable", "A", "b"),
      edge("confusable", "b", "A"),
      edge("confusable", "A", "C"),
      edge("prerequisite", "A", "future"),
      edge("prerequisite", "A", "b"),
    ];
    const result = value(scheduleDue(input, scope, review, now, relations));
    expect(
      result.map(({ conceptId, score, features }) => ({ conceptId, score, features })),
    ).toEqual([
      { conceptId: "C", score: 41, features: { overdue: 8, support: 1, relation: 1, stage: 0 } },
      { conceptId: "A", score: 27, features: { overdue: 7, support: 0, relation: 2, stage: 1 } },
      { conceptId: "b", score: 18, features: { overdue: 5, support: 0, relation: 1, stage: 1 } },
    ]);
    expect(result[1]?.reasons).toEqual([
      { code: "OVERDUE_DAYS", value: 7 },
      { code: "SUPPORT_NEEDED", value: 0 },
      { code: "RELATED_DUE", value: 2 },
      { code: "REVIEW_STAGE", value: 1 },
    ]);
    expect(result[0]?.recommendationKind).toBe("support");
    expect(value(scheduleDue(input, scope, review, now, relations, 2))).toEqual(result.slice(0, 2));
    expect(value(scheduleDue(input, scope, review, now, relations, 0))).toEqual([]);
    expect(
      value(
        scheduleDue(
          input,
          scope,
          { ...review, concepts: [...review.concepts].reverse() },
          now,
          [...relations].reverse(),
        ),
      ),
    ).toEqual(result);
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result[0]?.features)).toBe(true);
    expect(Object.isFrozen(result[0]?.reasons[0])).toBe(true);
  });

  it("defaults to zero weights and sorts ties by date then ASCII ID, including exact due", () => {
    const input = elapsedPolicy();
    const events = [
      practice(0, "z", 0),
      practice(1, "a", 0),
      practice(2, "Z", 0),
      practice(3, "first", -day),
      practice(4, "later", 1),
    ];
    const review = value(rebuildReview(input, scope, events, 3 * day));
    const ranked = value(scheduleDue(input, scope, review, 3 * day));
    expect(ranked.map((item) => item.conceptId)).toEqual(["first", "Z", "a", "z"]);
    expect(ranked.every((item) => item.score === 0)).toBe(true);
    expect(ranked[3]?.features.overdue).toBe(0);
    expect(value(scheduleDue(input, scope, value(rebuildReview(input, scope, [], 0)), 0))).toEqual(
      [],
    );
  });

  it("counts only outgoing prerequisite edges and allows confusability cycles", () => {
    const input = policy();
    const review = value(rebuildReview(input, scope, history(), now));
    const ranked = value(scheduleDue(input, scope, review, now, [edge("prerequisite", "A", "b")]));
    expect(ranked.find((item) => item.conceptId === "A")?.features.relation).toBe(1);
    expect(ranked.find((item) => item.conceptId === "b")?.features.relation).toBe(0);
    expect(
      scheduleDue(input, scope, review, now, [
        edge("confusable", "A", "b"),
        edge("confusable", "b", "C"),
        edge("confusable", "C", "A"),
      ]).ok,
    ).toBe(true);
  });

  it("refuses invalid relations and prerequisite cycles even outside the due queue or at zero limit", () => {
    const input = policy();
    const review = value(rebuildReview(input, scope, history(), now));
    const invalid = [
      [edge("prerequisite", "A", "A")],
      [edge("confusable", "A", "missing")],
      [edge("prerequisite", "future", "unseen"), edge("prerequisite", "unseen", "future")],
      [{ ...edge("confusable", "A", "b"), extra: true }],
      [{ ...edge("confusable", "A", "b"), kind: "unknown" }],
      null,
      Array(1),
    ];
    for (const relations of invalid) {
      expect(scheduleDue(input, scope, review, now, relations, 0)).toEqual({
        ok: false,
        errors: [{ code: "INVALID_RELATION", field: "relations" }],
      });
    }
    expect(scheduleDue(input, scope, review, now, Array(10_001))).toEqual({
      ok: false,
      errors: [{ code: "RESOURCE_LIMIT_EXCEEDED", field: "relations", limit: 10_000 }],
    });
  });

  it("rejects stale, mismatched, malformed and duplicate projections and bad limits", () => {
    const input = policy();
    const review = value(rebuildReview(input, scope, history(), now));
    expect(scheduleDue(input, scope, review, now + 1)).toEqual({
      ok: false,
      errors: [{ code: "REBUILD_REQUIRED", field: "evaluatedAtMs" }],
    });
    expect(scheduleDue(input, "other", review, now)).toEqual({
      ok: false,
      errors: [{ code: "SCOPE_MISMATCH", field: "scopeId" }],
    });
    expect(scheduleDue(elapsedPolicy(), scope, review, now)).toEqual({
      ok: false,
      errors: [{ code: "POLICY_MISMATCH", field: "policyIdentity" }],
    });
    for (const malformed of [
      { ...review, concepts: [...review.concepts, review.concepts[0]] },
      { ...review, concepts: [{ ...review.concepts[0], stageIndex: 63 }] },
      { ...review, identity: { ...review.identity, algorithmVersion: "2" } },
      { ...review, identity: { ...review.identity, schemaVersion: 2 } },
      { ...review, concepts: [{ ...review.concepts[0], needsSupport: "private-canary" }] },
    ]) {
      const result = scheduleDue(input, scope, malformed, now);
      expect(result.ok).toBe(false);
      expect(JSON.stringify(result)).not.toContain("private-canary");
    }
    for (const limit of [-1, 1001, 1.5, NaN, null, "1"]) {
      expect(scheduleDue(input, scope, review, now, undefined, limit).ok).toBe(false);
    }
    expect(scheduleDue(input, scope, review, Infinity).ok).toBe(false);
    const relation = {
      kind: "confusable",
      get fromConceptId() {
        throw new Error("must not execute");
      },
      toConceptId: "b",
    };
    expect(scheduleDue(input, scope, review, now, [relation]).ok).toBe(false);
  });

  it("rejects contradictory support and probe recommendations in actual replay results", () => {
    const input = policy();
    const review = value(rebuildReview(input, scope, history(), now));
    const invalid = { ok: false, errors: [{ code: "INVALID_EVENT", field: "concepts" }] };
    function altered(id: string, fields: Partial<ConceptProjection>) {
      return {
        ...review,
        concepts: review.concepts.map((concept) =>
          concept.conceptId === id ? { ...concept, ...fields } : concept,
        ),
      };
    }
    expect(
      scheduleDue(
        input,
        scope,
        altered("C", { needsSupport: false, recommendationKind: "ordinary" }),
        now,
      ),
    ).toEqual(invalid);
    expect(
      scheduleDue(
        input,
        scope,
        altered("A", { needsSupport: true, recommendationKind: "support" }),
        now,
      ),
    ).toEqual(invalid);
    expect(
      scheduleDue(input, scope, altered("A", { recommendationKind: "transfer" }), now),
    ).toEqual(invalid);
    expect(
      scheduleDue(input, scope, altered("A", { recommendationKind: "delayed_retrieval" }), now),
    ).toEqual(invalid);
  });

  it.each(["support", "keep", "restart"] as const)(
    "validates final-stage and maintenance recommendations under %s",
    (action) => {
      const input = policy();
      input.scheduling.intervalsDays = [1];
      input.scheduling.longProbeAction = action;
      input.scheduling.supportAfterMisses = 3;
      const clock = 100 * day;
      for (const maintained of [false, true]) {
        const passes = maintained
          ? [practice(0, "A", 0), practice(1, "A", day)]
          : [practice(0, "A", 0)];
        const before = value(rebuildReview(input, scope, passes, clock));
        const kind = maintained ? "transfer" : "delayed_retrieval";
        expect(value(scheduleDue(input, scope, before, clock))[0]?.recommendationKind).toBe(kind);
        expect(
          scheduleDue(
            input,
            scope,
            {
              ...before,
              concepts: before.concepts.map((concept) => ({
                ...concept,
                recommendationKind: "ordinary",
              })),
            },
            clock,
          ).ok,
        ).toBe(false);
        const failed = value(
          rebuildReview(input, scope, [...passes, practice(2, "A", 2 * day, "fail")], clock),
        );
        const ranked = value(scheduleDue(input, scope, failed, clock));
        expect(ranked[0]?.features.support).toBe(action === "support" ? 1 : 0);
        expect(ranked[0]?.recommendationKind).toBe(
          action === "support" ? "support" : action === "restart" ? "ordinary" : kind,
        );
        const tampered = {
          ...failed,
          concepts: failed.concepts.map((concept) => ({
            ...concept,
            needsSupport: action !== "support",
            recommendationKind: action === "support" ? kind : "support",
          })),
        };
        expect(scheduleDue(input, scope, tampered, clock).ok).toBe(false);
        const reset = value(
          rebuildReview(
            input,
            scope,
            [...passes, practice(2, "A", 2 * day, "fail"), practice(3, "A", 3 * day)],
            clock,
          ),
        );
        expect(value(scheduleDue(input, scope, reset, clock))[0]?.features.support).toBe(0);
      }
    },
  );

  it("enforces one aggregate string budget across a real review and duplicate raw relations", () => {
    const input = policy();
    const ids = Array.from({ length: 1000 }, (_, index) => `c-${index}`.padEnd(128, "x"));
    const events = Array.from({ length: 10_000 }, (_, index) => ({
      ...practice(index, ids[index % ids.length] as string, 0),
      eventId: `event-${index}`.padEnd(128, "x"),
    }));
    const review = value(rebuildReview(input, scope, events, now));
    const relation = edge("confusable", ids[0] as string, ids[1] as string);

    // Independent count of ordinary JSON string values; derived identity encodings
    // are separately bounded. Each raw relation contributes 266 code units.
    function stringUnits(input: unknown): number {
      if (typeof input === "string") {
        return input.length;
      }
      if (input !== null && typeof input === "object") {
        return Object.values(input).reduce((total: number, item) => total + stringUnits(item), 0);
      }
      return 0;
    }
    const ordinaryReview = {
      ...review,
      identity: { ...review.identity, policyIdentity: "", watermark: "" },
    };
    const remaining = 4_000_000 - stringUnits(input) - scope.length - stringUnits(ordinaryReview);
    const maximum = Math.floor(remaining / stringUnits(relation));
    expect(maximum).toBeGreaterThan(0);
    expect(maximum).toBeLessThan(10_000);
    const within = Array.from({ length: maximum }, () => relation);
    expect(value(scheduleDue(input, scope, review, now, within, 0))).toEqual([]);
    expect(scheduleDue(input, scope, review, now, [...within, relation], 0)).toEqual({
      ok: false,
      errors: [{ code: "RESOURCE_LIMIT_EXCEEDED", field: "relations", limit: 4_000_000 }],
    });
    expect(
      scheduleDue(
        input,
        scope,
        review,
        now,
        Array.from({ length: 10_000 }, () => relation),
      ).ok,
    ).toBe(false);
  });

  it("caps elapsed days safely for opposite-end instants and bounds score", () => {
    const input = {
      ...elapsedPolicy(),
      priority: { overdue: 1000, support: 1000, relation: 1000, stage: 1000 },
    };
    const edgeMs = 8_640_000_000_000_000;
    const review = value(rebuildReview(input, scope, [practice(0, "A", -edgeMs)], edgeMs));
    const ranked = value(scheduleDue(input, scope, review, edgeMs));
    expect(ranked[0]?.features.overdue).toBe(3650);
    expect(ranked[0]?.score).toBe(3_651_000);
  });

  it("handles the bounded queue and relation graph without recursive traversal", () => {
    const input = policy();
    const ids = Array.from({ length: 1000 }, (_, index) => `c-${index}`);
    const events = ids.map((id, index) => practice(index, id, 0));
    const review = value(rebuildReview(input, scope, events, now));
    const relations: ConceptRelation[] = [];
    for (let from = 0; from < 1000; from += 1) {
      for (let offset = 1; offset <= 10; offset += 1) {
        relations.push(edge("confusable", `c-${from}`, `c-${(from + offset) % 1000}`));
      }
    }
    const ranked = value(scheduleDue(input, scope, review, now, relations, 1000));
    expect(ranked).toHaveLength(1000);
    expect(ranked.every((item) => item.features.relation === 20)).toBe(true);
    const chain = Array.from({ length: 999 }, (_, index) =>
      edge("prerequisite", `c-${index}`, `c-${index + 1}`),
    );
    expect(scheduleDue(input, scope, review, now, chain).ok).toBe(true);
    expect(
      scheduleDue(input, scope, review, now, [...chain, edge("prerequisite", "c-999", "c-0")]).ok,
    ).toBe(false);
    expect(scheduleDue(input, scope, { ...review, concepts: Array(1001) }, now)).toEqual({
      ok: false,
      errors: [{ code: "RESOURCE_LIMIT_EXCEEDED", field: "concepts", limit: 1000 }],
    });
  });
});

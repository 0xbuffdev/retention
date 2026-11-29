import {
  advanceReview,
  type EligibleCreditedRetrieval,
  evaluateReadiness,
  explainReview,
  type Policy,
  type PracticeObservation,
  type Result,
  rebuildReview,
  scheduleDue,
  validateEvents,
  validatePolicy,
} from "@0xbuff/retention";

function check(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function value<T>(result: Result<T>): T {
  check(result.ok, "Unexpected typed failure");
  return result.value;
}

const day = 86_400_000;
const scopeId = "deck";
const conceptId = "binary-search";
const practicePolicy: Policy = {
  schemaVersion: 1,
  algorithmVersion: "1",
  policyId: "deck",
  policyVersion: "v1",
  scheduling: {
    intervalsDays: [1, 3, 7],
    retryDays: 1,
    maintenanceDays: 30,
    supportAfterMisses: 2,
    longProbeAction: "support",
    dateArithmetic: "elapsed_milliseconds",
  },
};
const practice: PracticeObservation = {
  schemaVersion: 1,
  kind: "practice_observation",
  scopeId,
  conceptId,
  eventId: "practice",
  sequence: 0,
  atMs: 0,
  sessionId: "practice-session",
  outcome: "pass",
  fresh: true,
  hints: 0,
  ladder: 3,
};
const normalized = value(validatePolicy(practicePolicy));
const history = value(validateEvents(scopeId, [practice, practice]));
check(history.length === 1, "Duplicate event changed history");
const review = value(rebuildReview(normalized, scopeId, history, day));
check(review.concepts[0]?.dueAtMs === day, "Wrong due time");
check(review.concepts[0]?.candidate === undefined, "Unexpected candidate");
check(value(scheduleDue(normalized, scopeId, review, day)).length === 1, "Wrong due queue");
check(value(explainReview(review)).concepts.length === 1, "Missing explanation");
check(
  value(evaluateReadiness(normalized, scopeId, conceptId, history, day)) === null,
  "Practice-only readiness must be null",
);
const advanced = value(advanceReview(normalized, scopeId, review.identity, history, [], day));
check(JSON.stringify(advanced) === JSON.stringify(review), "Advance diverged from rebuild");

// Synthetic host-admitted records: Retention itself cannot authenticate their provenance.
const eligiblePolicy: Policy = {
  ...practicePolicy,
  eligibility: {
    eligibilityPolicyVersion: "v1",
    minSuccesses: 2,
    minSessions: 2,
    minSpanMs: day,
    requireFresh: true,
    maxHints: 0,
    minLadder: 3,
    onFailure: "reset",
    onNonqualifying: "ignore",
  },
};
function credited(sequence: number, atMs: number): EligibleCreditedRetrieval {
  return {
    ...practice,
    kind: "eligible_credited_retrieval",
    eventId: `credit-${sequence}`,
    sequence,
    atMs,
    sessionId: `session-${sequence}`,
    fresh: true,
    hints: 0,
    ladder: 3,
    eligibilityPolicyVersion: "v1",
    creditDecisionId: `decision-${sequence}`,
    decisionVersion: 1,
    outcome: "pass",
  };
}
const first = credited(1, day);
const second = credited(2, 2 * day);
const initial = value(rebuildReview(eligiblePolicy, scopeId, [practice, first], 2 * day));
check(initial.concepts[0]?.candidate?.qualifyingSuccesses === 1, "Practice counted as credit");
const admitted = value(
  advanceReview(eligiblePolicy, scopeId, initial.identity, [practice, first], [second], 2 * day),
);
check(admitted.concepts[0]?.candidate?.readiness === "candidate_ready", "Candidate not ready");
check(
  JSON.stringify(
    value(
      evaluateReadiness(eligiblePolicy, scopeId, conceptId, [practice, first, second], 2 * day),
    ),
  ) === JSON.stringify(admitted.concepts[0]?.candidate),
  "Readiness query differs",
);

// Legacy and forged tags fail closed; the host ledger is outside the package.
const ledger = Object.freeze({ officialGrade: 70 });
const canary = "PRIVATE-LEARNER-CANARY";
const invalid = rebuildReview(
  eligiblePolicy,
  scopeId,
  [{ ...practice, schemaVersion: 0, answer: canary }],
  2 * day,
);
check(!invalid.ok, "Legacy event accepted");
check(!JSON.stringify(invalid).includes(canary), "Diagnostic leaked payload");
check(
  !validateEvents(scopeId, [{ ...practice, kind: "eligible_credited_retrieval", trusted: true }])
    .ok,
  "Forged tag accepted",
);
check(ledger.officialGrade === 70, "Ledger changed");
console.log("Packed practice and admitted-evidence consumer passed.");

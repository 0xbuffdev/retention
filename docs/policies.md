# Policy validation

`validatePolicy(input)` returns a discriminated result with a detached, immutable normalized policy or safe structured diagnostics. Use the normalized policy with the public replay operations.

```ts
import { validatePolicy } from "@0xbuff/retention";

const result = validatePolicy({
  schemaVersion: 1,
  algorithmVersion: "1",
  policyId: "flashcards",
  policyVersion: "v1",
  scheduling: {
    intervalsDays: [1, 3, 7],
    retryDays: 1,
    maintenanceDays: 30,
    supportAfterMisses: 2,
    longProbeAction: "support",
    dateArithmetic: "elapsed_milliseconds",
  },
});
```

All scheduling fields are required. Interval order is preserved. Intervals, retry and maintenance are integers from 1 to 3650 days; there must be 1 to 64 intervals. Support activates at the authored miss threshold (1 to 1000). The optional `priority` object accepts all four integer weights `overdue`, `support`, `relation`, and `stage` (0 to 1000). Omitting priority sets all ranking weights to zero. See [due ranking](priority.md). Policy identifiers and version identifiers are bounded ASCII identifiers.

For `local_calendar_days`, include `scheduling.calendarProfile` with `zoneId`, `rulesVersion`, `coverageStartMs`, `coverageEndMs`, `initialOffsetMinutes` and `transitions`. Each transition has `atMs` and `offsetMinutes`. Coverage ends exclusively. Offsets are integer minutes in ±1440; transitions are strictly ordered and inside coverage. The caller supplies the rules; no system timezone data is consulted. The entire possible target window must be covered, including the shifted target when resolving a gap. Folds choose the earliest valid instant.

Elapsed arithmetic uses exactly 86,400,000 milliseconds per day. Local arithmetic adds civil days to a local wall-time scalar before resolving the offset. Internal time helpers are not public APIs. Public replay enforces policy identity when advancing.

## Optional eligibility

Omit `eligibility` for practice-only use. To configure the separate advisory candidate projection, supply all of these fields alongside `scheduling`:

```ts
const eligibility = {
  eligibilityPolicyVersion: "v1",
  minSuccesses: 3,
  minSessions: 2,
  minSpanMs: 86_400_000,
  requireFresh: true,
  maxHints: 0,
  minLadder: 3,
  onFailure: "reset",
  onNonqualifying: "ignore",
};
```

These values are illustrative, not defaults. Successes range from 1 to 1000, sessions from 1 to `minSuccesses`, span from zero to the largest safe integer in milliseconds, and hint and ladder thresholds from zero to 1000. The version is a bounded ASCII identifier. Freshness must be a boolean; both actions must be `reset` or `ignore`.

The internal qualification step considers only surviving credited observations from reconciliation. A matching-version pass qualifies when freshness (if required), maximum hints and minimum ladder are satisfied. A matching-version failure uses `onFailure`; a version mismatch or nonqualifying pass uses `onNonqualifying`. Practice observations never enter this classification, even with equivalent metadata. Validation and qualification cannot authenticate a credited tag or model claim. The host must independently admit evidence before supplying a history. Streaks count qualifying successes and distinct sessions from the first qualifying instant; reset clears the entire streak. See [replay and readiness](replay.md).

The validator accepts only the closed current schema, including dense ordinary arrays and own enumerable data properties. It does not invoke getters or support arbitrary executable objects and proxies.

The validator checks array lengths before reading entries and stops its enumerable-key inspection at the first unexpected property. It still needs full own-key reflection to reject nonenumerable and symbol properties. JavaScript engines may materialize key lists even during early-exit enumeration; no portable bounded own-key iterator exists. The schema limits bound value traversal and accepted data, not the engine's inspection cost for arbitrary already-materialized malformed objects. Hosts accepting untrusted serialized data must enforce input-size and shape budgets before materializing it. Retention's validation and limits still apply to the resulting data; this admission boundary does not relax the closed schema.

Canonical identity compares complete normalized content, preserving array order and sorting object keys, rather than trusting a version label. Identity is not authentication.

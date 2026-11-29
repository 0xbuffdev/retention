# History reconciliation

The internal reconciliation layer prepares a complete scoped history for the scheduler. Public replay validates the policy and reconciles the complete scope before computing schedules and advisory readiness.

Reconciliation validates and deduplicates every input event, validates the explicit clock and sorts the distinct records by durable sequence. It then indexes each credited decision, resolves its replacements and revocations, and applies event and scope deletion controls. Surviving observations are sorted by effective time, root sequence and ASCII event ID.

Corrections preserve the original observation's effective time and sequence but replace its evidence, decision ID and version. The active replacement's event ID identifies the correction. A revocation leaves no active observation. All previous decision IDs remain reserved; a fork, reused ID, missing earlier target, wrong version or cross-concept target fails the entire operation.

Event deletions resolve against the complete history, including records that arrive after a deletion. A deletion of any credited root, correction or revocation suppresses its chain. Scope deletion uses the highest inclusive cutoff and compares it against each observation's root sequence. Deletions do not bypass correction-chain integrity checks. An unresolved deletion target is retained as a tombstone. Known cross-concept targets and deletion controls cannot be deleted by another event deletion.

Future observations are validated but excluded until their effective time. Future corrections or revocations are invalid. Deletions apply regardless of their timestamps.

The internal result contains immutable active observations, their applied event IDs in replay order, the controls and their IDs in sequence order, scope, evaluation clock and watermark. The version-one watermark is the canonical JSON array of **all distinct validated events in ascending sequence**, including inactive, future and suppressed events and unresolved tombstones. It is independent of input order, duplicate entries and evaluation time. It is content identity, not evidence of authenticity or completeness; it contains event data and must be handled as such.

The host supplies complete relevant history and owns authorization, durable sequence, physical erasure and stale-generation protection. The library neither persists data nor grants credit. See [event validation](events.md) for shape and input limits.

## Public review operations

```ts
import { advanceReview, evaluateReadiness, explainReview, rebuildReview } from "@0xbuff/retention";

const first = rebuildReview(policy, scopeId, events, nowMs);
if (first.ok) {
  const explanation = explainReview(first.value);
  const next = advanceReview(policy, scopeId, first.value.identity, events, appendedEvents, nextMs);
}
const candidate = evaluateReadiness(policy, scopeId, conceptId, events, nowMs);
```

The example assumes the application supplies a policy, complete scoped events and explicit clocks. All operations return discriminated results. Rebuild returns an identity, ordered applied/control event IDs, lifecycle reasons, and concept projections in ASCII concept-ID order. Concepts named in the history but with no surviving observation have an unobserved practice projection; an empty history names no concepts. No eligibility policy means no candidate field, and the single-concept readiness query returns null. With eligibility configured, querying a concept without active credited observations returns unknown.

Practice scheduling uses all active observations. Candidate aggregation uses only reconciled credited evidence, independent of practice. The qualifying span runs from the first to last qualifying success, never the evaluation clock. A reset clears all streak counters and timestamps. A candidate is advisory, not mastery or an official decision.

Advance requires the exact prior identity and complete prior history, including suppressed and future events. A changed policy, incompatible identity, missing history or backward clock requires explicit rebuild. The appended records may include late effective observations or identical duplicates; the combined history is validated and replayed from scratch. A supplied identity is not authenticated evidence. Both raw input arrays, including duplicates, count toward the raw-entry and aggregate string limits. Advance checks those limits across the policy, scope, prior identity and raw events before replaying either history. A resource-limit failure returns RESOURCE_LIMIT_EXCEEDED, including when the prior prefix alone exceeds the limit. The validated events are reused for both reference replays without charging them twice.

Explain accepts a successful rebuild or advance value and returns only fixed reason codes, bounded numeric arguments and concept identifiers. It does not interpret raw correction reason strings, revalidate evidence or rerun scheduling. It validates the closed result envelope, identity, event IDs, projection states, counts, timestamps and reason bounds. The canonical identity strings have separate derived size limits and are treated as opaque content identifiers here; only advance verifies them against replayed input. Explanation is not a projection authenticity check.

Use [due ranking](priority.md) to select recommendations from a current review result without replaying its history.

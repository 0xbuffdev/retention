# History reconciliation

The internal reconciliation layer prepares a complete scoped history for the scheduler. The public replay operations are not available yet; `validateEvents` remains the public event-validation entry point.

Reconciliation validates and deduplicates every input event, validates the explicit clock and sorts the distinct records by durable sequence. It then indexes each credited decision, resolves its replacements and revocations, and applies event and scope deletion controls. Surviving observations are sorted by effective time, root sequence and ASCII event ID.

Corrections preserve the original observation's effective time and sequence but replace its evidence, decision ID and version. The active replacement's event ID identifies the correction. A revocation leaves no active observation. All previous decision IDs remain reserved; a fork, reused ID, missing earlier target, wrong version or cross-concept target fails the entire operation.

Event deletions resolve against the complete history, including records that arrive after a deletion. A deletion of any credited root, correction or revocation suppresses its chain. Scope deletion uses the highest inclusive cutoff and compares it against each observation's root sequence. Deletions do not bypass correction-chain integrity checks. An unresolved deletion target is retained as a tombstone. Known cross-concept targets and deletion controls cannot be deleted by another event deletion.

Future observations are validated but excluded until their effective time. Future corrections or revocations are invalid. Deletions apply regardless of their timestamps.

The internal result contains immutable active observations, their applied event IDs in replay order, the controls and their IDs in sequence order, scope, evaluation clock and watermark. The version-one watermark is the canonical JSON array of **all distinct validated events in ascending sequence**, including inactive, future and suppressed events and unresolved tombstones. It is independent of input order, duplicate entries and evaluation time. It is content identity, not evidence of authenticity or completeness; it contains event data and must be handled as such.

The host supplies complete relevant history and owns authorization, durable sequence, physical erasure and stale-generation protection. The library neither persists data nor grants credit. See [event validation](events.md) for shape and input limits.

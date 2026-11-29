# Architecture

Retention is a standalone review-scheduling engine. The engine takes an explicit policy, clock and bounded history for one scope and returns advisory projections without side effects. Consumers own admission, persistence, authorization and official decisions.

## Current layout

- `src/index.ts`: explicit validation, replay, readiness, ranking and explanation operations and contract types.
- `src/contracts/` and `src/errors.ts`: versioned policy and event shapes and result envelopes.
- `src/validation/`: bounded own-data shape checks, scheduling and eligibility policy validation, and scoped event validation.
- `src/time/`: checked elapsed days and explicit calendar segments, without runtime timezone data.
- `src/events/`: canonical identity, ordering, indexed correction chains and deletion resolution.
- `src/replay/`: full-history reconciliation, canonical watermark, public rebuild, advance and readiness orchestration.
- `src/scheduling/`: practice transitions and interval arithmetic.
- `src/priority/`: due selection, bounded features, relation graph checks and deterministic ranking.
- `src/explanation/`: fixed reason codes and lifecycle explanations.
- `src/readiness/`: internal eligible-only qualification and candidate streak aggregation.
- `tests/unit/` and `tests/fixtures/`: policy, time, event, lifecycle, qualification, identity and export-boundary tests.
- `scripts/`: architecture, distribution and independent packed-consumer checks.
- `tests/consumer/`: independent package consumer fixtures compiled against the installed archive.
- Root configuration and CI: strict TypeScript, Vitest, tsdown, Biome and frozen pnpm dependencies.

## Replay and projection layers

The internal replay layer validates and reconciles events. Public orchestration calculates practice schedules and eligible-only readiness separately from that result. Due ranking consumes compatible projections. Time arithmetic consumes explicit calendar rules or elapsed milliseconds. Explanations are structured and do not run the scheduler.

Keep lower layers independent of public orchestration and the root entry. No runtime dependencies, hidden clocks, randomness, locale services, network or filesystem. Do not add empty directories or speculative exports.

The [canonical architecture](https://github.com/0xbuffdev/context/blob/main/repos/retention/architecture.md), [specification](https://github.com/0xbuffdev/context/blob/main/repos/retention/specs/0001-review-scheduling.md) and [tickets](https://github.com/0xbuffdev/context/blob/main/repos/retention/tickets.md) contain the target layout and contract; these planning documents may require organization access. Policy, time, event validation, reconciliation, scheduling, candidate aggregation, public replay, explanations and due ranking are implemented.

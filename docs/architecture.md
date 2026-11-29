# Architecture

Retention is a standalone review-scheduling engine. The planned engine takes an explicit policy, clock and bounded history for one scope and returns advisory projections without side effects. Consumers own admission, persistence, authorization and official decisions.

## Current layout

- `src/index.ts`: explicit policy and event validation and contract types.
- `src/contracts/` and `src/errors.ts`: versioned policy and event shapes and result envelopes.
- `src/validation/`: bounded own-data shape checks, scheduling and eligibility policy validation, and scoped event validation.
- `src/time/`: checked elapsed days and explicit calendar segments, without runtime timezone data.
- `src/events/`: canonical identity, ordering, indexed correction chains and deletion resolution.
- `src/replay/`: internal full-history reconciliation and canonical watermark.
- `src/readiness/`: internal eligible-only qualification and reset/ignore classification.
- `tests/unit/` and `tests/fixtures/`: policy, time, event, lifecycle, qualification, identity and export-boundary tests.
- `scripts/`: architecture and distribution checks.
- Root configuration and CI: strict TypeScript, Vitest, tsdown, Biome and frozen pnpm dependencies.

## Planned layers

The internal replay layer validates and reconciles events. Future orchestration will calculate practice schedules and eligible-only readiness separately from that result. Due ranking consumes compatible projections. Time arithmetic consumes explicit calendar rules or elapsed milliseconds. Explanations are structured and do not run the scheduler.

Keep lower layers independent of public orchestration and the root entry. No runtime dependencies, hidden clocks, randomness, locale services, network or filesystem. Do not add empty directories or speculative exports.

The [canonical architecture](https://github.com/0xbuffdev/context/blob/main/repos/retention/architecture.md), [specification](https://github.com/0xbuffdev/context/blob/main/repos/retention/specs/0001-review-scheduling.md) and [tickets](https://github.com/0xbuffdev/context/blob/main/repos/retention/tickets.md) contain the target layout and contract; these planning documents may require organization access. Policy, time, event validation, internal reconciliation and eligible-only qualification are implemented; public replay, scheduling, candidate aggregation and ranking are not implemented.

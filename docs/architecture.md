# Architecture

Retention is a standalone review-scheduling engine. The planned engine takes an explicit policy, clock and bounded history for one scope and returns advisory projections without side effects. Consumers own admission, persistence, authorization and official decisions.

## Current layout

- `src/index.ts`: public entry point, currently without scheduler exports.
- `tests/unit/`: initial export-boundary test.
- `scripts/`: architecture and distribution checks.
- Root configuration and CI: strict TypeScript, Vitest, tsdown, Biome and frozen pnpm dependencies.

## Planned layers

The replay layer validates and reconciles events before calculating practice schedules and eligible-only readiness separately. Due ranking consumes compatible projections. Time arithmetic consumes explicit calendar rules or elapsed milliseconds. Explanations are structured and do not run the scheduler.

Keep lower layers independent of public orchestration and the root entry. No runtime dependencies, hidden clocks, randomness, locale services, network or filesystem. Do not add empty directories or speculative exports.

The [canonical architecture](https://github.com/0xbuffdev/context/blob/main/repos/retention/architecture.md), [specification](https://github.com/0xbuffdev/context/blob/main/repos/retention/specs/0001-review-scheduling.md) and [tickets](https://github.com/0xbuffdev/context/blob/main/repos/retention/tickets.md) contain the target layout and contract; these planning documents may require organization access. Only the source foundation exists today.

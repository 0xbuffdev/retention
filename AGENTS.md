# AGENTS.md

Repository-wide instructions for working on Retention.

## Contract and scope

Retention is a standalone review-scheduling engine. It calculates due dates, support recommendations and advisory readiness from explicit policies and learning observations. It does not authenticate evidence, award credit, certify mastery or own learner records.

- Before changing behavior, read the [specification](https://github.com/0xbuffdev/context/blob/main/repos/retention/specs/0001-review-scheduling.md), [ADR](https://github.com/0xbuffdev/context/blob/main/repos/retention/adr/0001-deterministic-scheduling.md), [source architecture](https://github.com/0xbuffdev/context/blob/main/repos/retention/architecture.md) and [implementation tickets](https://github.com/0xbuffdev/context/blob/main/repos/retention/tickets.md). These maintainer documents may require organization access; if unavailable, use the public source documentation and ask maintainers to resolve missing contract details.
- Accepted contracts govern intended behavior; source, tests and package exports establish implemented behavior. Check specification approval, ticket dependencies and acceptance criteria. Report contradictions instead of silently choosing semantics. Do not implement proposed amendments as accepted.
- Keep Retention independently usable without a model, network, database, framework, account, curriculum or another engine. No private application imports, mandatory runtime dependencies, provider SDKs, telemetry or host services. Architectural and public contract changes require review.
- Keep public guides focused on implemented behavior and reader tasks. Track ticket IDs, requirement coverage and historical acceptance evidence in the canonical tracker and PRs. Do not duplicate the specification here.

## Working on a ticket

- Start from current `main` on a focused branch unless continuing an existing PR. Inspect the working tree and preserve unrelated changes. Implement one accepted ticket per PR in the dependency order recorded in the tracker; do not pull in blocked or optional follow-ups.
- Identify affected contracts, module boundaries and acceptance cases before editing. Finish the required behavior without speculative abstractions, duplicate implementations or empty scaffolding.
- Follow the source architecture: contracts and validation, time arithmetic, event identity and lifecycle, replay orchestration, scheduling, readiness, priority and explanations have distinct responsibilities. Keep dependencies acyclic; lower layers never import the root entry, orchestrators or consumer examples.
- Share canonical encoding between policy identity, event identity and watermarks without introducing a validator dependency cycle. Keep public readiness behind reconciliation and explanation independent of scheduling.
- Export only implemented, supported operations and types through `src/index.ts`. No wildcard deep exports, placeholder public operations or legacy compatibility layer. Update types, tests, examples, documentation and export checks together when approved behavior changes.

## Determinism and time

- Keep the core synchronous, side-effect-free and nonmutating. Identical validated history, policy, algorithm revision and clock must produce identical projections and ordered reasons. No implicit clocks, randomness, locale-dependent comparison, environment lookup, filesystem or network access, or shared mutable state.
- Require explicit integer Unix milliseconds and authored, versioned policies. Preserve interval order and canonical policy identity; a changed policy requires explicit rebuild, even if its human-readable version is unchanged. Do not invent policy defaults or treat example review intervals as universal learning rules.
- Use checked integer arithmetic for elapsed time and immutable caller-supplied rules for local-calendar calculations. Respect coverage, fold/gap resolution and overflow semantics. Do not consult runtime timezone data or infer a timezone from the host.

## Lifecycle and evidence

- Validate shape, version, scope and bounds before reconciling events. Deduplicate identical canonical events; reject conflicting identities, duplicate sequences and invalid correction chains. Apply controls in durable sequence order and replay surviving observations in the specified effective-time order.
- Corrections replace existing decisions; they are not extra successes. Revocations and event/scope deletion controls suppress affected history, including late arrivals and later corrections. Preserve the distinction between future observations and future credit controls. Do not fabricate missing history or return partial authoritative projections on invalid input.
- Full replay is the reference. Advance must verify the complete prior prefix and projection identity before rebuilding. Reject incompatible policy, scope, version, watermark or clock; never introduce an opaque snapshot fast path or silent migration.
- Keep practice scheduling separate from eligible-only readiness. Practice cannot satisfy eligibility, and an event tag, model claim or digest cannot authenticate credit. Qualifying streaks start at the first qualifying success; count distinct sessions and apply the declared reset/ignore rules. Without an eligibility policy, return no candidate projection.
- Preserve transition semantics for early practice, misses, support, delayed probes, maintenance and unobserved outcomes. Rank only compatible current projections; validate relation endpoints and prerequisite cycles, and preserve deterministic ties. Never turn advisory readiness into grades, mastery, credentials or entitlements.
- The host owns evidence admission, authorization, history completeness, clock accuracy, persistence, physical erasure, stale-generation rejection, notifications and official decisions. A library test cannot certify those external guarantees.

## Validation and resource safety

- Accept inert JSON data, not arbitrary executable objects. Enforce closed schemas, supported versions, own fields, finite safe integers, identifiers and all specified resource ceilings. Reject exotic objects and accessors; validation is not a sandbox for hostile JavaScript or proxies.
- Bound traversal and use indexed lifecycle resolution and bounded graph processing rather than repeated whole-history scans or unbounded recursion. Do not weaken resource guards for convenience.
- Return structured, stable diagnostics with deterministic failure ordering. Expose only permitted safe field names, validated bounded IDs and numeric limits. Never echo raw payloads, private learner data or exceptions; failure must have no storage, logging or academic effects.

## Toolchain and validation

Use Node.js 24+, pnpm 11.2.2, strict TypeScript, ESM, Vitest, tsdown and Biome as configured in the repository. Follow the ES2022/bundler-resolution architecture and extensionless relative TypeScript imports. Keep tooling development-only and follow the configured formatter/linter. Do not hand-edit generated `dist/` files.

Run from the repository root:

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm check
```

Use `pnpm exec vitest run <test-path>` for focused tests. Run `pnpm check:architecture`, `pnpm build` and `pnpm verify:dist` as needed. `pnpm verify:package` checks the built archive and independent consumers; `pnpm check` includes it. Report checks you could not run.

- Add positive, negative and boundary tests for every behavior change. Use independently derived golden vectors, seeded permutation/duplicate properties, advance/rebuild equivalence, calendar fold/gap/leap-day cases, correction/deletion replay, eligibility separation, ranking ties and resource-limit tests as relevant.
- Use synthetic fixtures and private-data canaries, never actual learner records, credentials or restricted product material. Keep tests reproducible; do not weaken assertions, skip cases or relax architecture guards to obtain a pass.
- Run focused tests during development and all applicable configured checks before review. Record the exact tested commit, commands, results and limitations. A documentation merge, stale CI result or Node-only test does not establish implementation, browser compatibility or release readiness.

## Review and release

- Prioritize nondeterminism, incorrect time arithmetic, invalid lifecycle acceptance, deleted-history resurrection, practice-to-credit leakage, policy/prefix mismatch, resource-bound bypasses, unsafe diagnostics, dependency violations and weakened gates. Include file/line, triggering condition, impact and a testable correction.
- PRs must identify the ticket where applicable, requirement coverage, changes, tests and outstanding limitations. Do not mark tickets complete without required review, merge and acceptance evidence.
- Obtain maintainer approval for each publication. Preserve Apache-2.0 and copyright notices, and verify source and contributor rights. Follow [release policy](docs/releasing.md): check the exact ESM/types archive, explicit archive/export allowlists and independent offline Node/TypeScript and browser consumers. Host integration requires separate acceptance. Release staging uses the protected manual OIDC workflow; keep it stage-only, validate the approved main commit and exact CI archive, and require interactive npm approval. Never store npm publishing tokens in CI.
- No merge, tag, publication, deployment, maintainer signing, relicensing or repository ownership/visibility change without explicit maintainer authorization.

# Retention

[![CI](https://github.com/0xbuffdev/retention/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/0xbuffdev/retention/actions/workflows/ci.yml) [![npm version](https://img.shields.io/npm/v/%400xbuff%2Fretention)](https://www.npmjs.com/package/@0xbuff/retention) [![License](https://img.shields.io/badge/license-Apache--2.0-blue)](https://github.com/0xbuffdev/retention/blob/main/LICENSE) [![Node.js](https://img.shields.io/badge/node-%3E%3D24-blue)](https://github.com/0xbuffdev/retention/blob/main/package.json)

Retention is a review-scheduling engine for learning applications. It uses a review policy and a history of learning observations to calculate when concepts are due for review, when learners need more practice and which reviews to prioritize.

Use it in flashcard apps or learning tools for mathematics and programming. Retention works offline, has no runtime dependencies and gives the same result for the same policy, history and clock. Applications own the learning records and any official assessment decisions.

## Installation

Retention requires Node.js 24 or later and ESM. Browser applications can use the ESM entry with an ES2022-compatible environment.

```sh
npm install @0xbuff/retention
```

Pin the version you have tested when deploying an application.

## Quick start

Schedule a review for a successfully recalled concept. This example uses elapsed days and evaluates the history one day after the observation.

```ts
import {
  rebuildReview,
  scheduleDue,
  type Policy,
  type PracticeObservation,
} from "@0xbuff/retention";

const day = 86_400_000;
const policy: Policy = {
  schemaVersion: 1,
  algorithmVersion: "1",
  policyId: "flashcards",
  policyVersion: "v1",
  scheduling: {
    intervalsDays: [1, 3, 7],
    retryDays: 1,
    maintenanceDays: 30,
    supportAfterMisses: 2,
    longProbeAction: "restart",
    dateArithmetic: "elapsed_milliseconds",
  },
};

const event: PracticeObservation = {
  schemaVersion: 1,
  scopeId: "deck",
  eventId: "review-1",
  sequence: 0,
  atMs: 0,
  kind: "practice_observation",
  conceptId: "binary-search",
  sessionId: "session-1",
  outcome: "pass",
};

const review = rebuildReview(policy, "deck", [event], day);
if (!review.ok) {
  throw new Error("Review failed");
}
const due = scheduleDue(policy, "deck", review.value, day);
if (!due.ok || due.value[0]?.dueAtMs !== day) {
  throw new Error("Expected a due review");
}
console.log(due.value);
```

The concept is due one day after the observation. The application can present the returned queue to the learner.

## Features

- Configurable review intervals, retries, maintenance and support recommendations.
- Delayed retrieval probes and deterministic due-review ranking.
- Elapsed-time or local-calendar scheduling with explicit timezone rules.
- History replay with duplicate detection, corrections, revocations and deletion controls.
- Optional advisory readiness based on independently admitted evidence.

## Architecture

```mermaid
flowchart LR
    H["History, policy, clock"] --> R["Reconcile"]
    R --> P["Practice schedule"]
    R --> C["Optional readiness"]
    P --> Q["Review result"]
    C --> Q
    Q --> D["Rank due reviews"]
```

The host supplies the complete history, policy and clock. Retention validates the input, applies lifecycle controls and replays surviving observations. Ranking selects due concepts from the resulting projection.

```mermaid
flowchart LR
    P["Practice"] --> S["Practice schedule"]
    E["Admitted evidence"] --> S
    E --> C["Candidate readiness"]
    K["Eligibility policy"] --> C
```

Only admitted credited evidence can qualify for candidate readiness. Retention cannot authenticate evidence, grant credit or certify mastery. The host handles persistence, authorization, erasure and notifications. See the [architecture guide](https://github.com/0xbuffdev/retention/blob/main/docs/architecture.md).

## Documentation

| Guide                                                                                 | Contents                                               |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| [API](https://github.com/0xbuffdev/retention/blob/main/docs/api.md)                   | Public operations and results                          |
| [Policies](https://github.com/0xbuffdev/retention/blob/main/docs/policies.md)         | Review intervals, time arithmetic and eligibility      |
| [Events](https://github.com/0xbuffdev/retention/blob/main/docs/events.md)             | Observations, lifecycle controls and validation        |
| [Replay](https://github.com/0xbuffdev/retention/blob/main/docs/replay.md)             | History reconstruction, readiness and explanations     |
| [Due ranking](https://github.com/0xbuffdev/retention/blob/main/docs/priority.md)      | Priority weights, concept relations and queue ordering |
| [Integration](https://github.com/0xbuffdev/retention/blob/main/docs/integration.md)   | Application responsibilities, failures and privacy     |
| [Architecture](https://github.com/0xbuffdev/retention/blob/main/docs/architecture.md) | Module boundaries and data flow                        |

## Development

```sh
git clone https://github.com/0xbuffdev/retention.git
cd retention
corepack enable
pnpm install --frozen-lockfile
pnpm check
```

Use Node.js 24 or later and pnpm 11.2.2. The full check covers architecture, typechecking, Biome, tests, the build and independent offline package consumers. CI also tests the installed package in Chromium.

See the [development guide](https://github.com/0xbuffdev/retention/blob/main/docs/development.md), [contribution guidelines](https://github.com/0xbuffdev/retention/blob/main/CONTRIBUTING.md), [security policy](https://github.com/0xbuffdev/retention/blob/main/SECURITY.md) and [release policy](https://github.com/0xbuffdev/retention/blob/main/docs/releasing.md). Report bugs or propose changes through the [issue tracker](https://github.com/0xbuffdev/retention/issues).

## License

[Apache-2.0](https://github.com/0xbuffdev/retention/blob/main/LICENSE). See [copyright and attribution](https://github.com/0xbuffdev/retention/blob/main/COPYRIGHT.md).

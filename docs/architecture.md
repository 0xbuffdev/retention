# Architecture

Retention calculates review projections from a policy, a clock and a bounded history for one scope. Its seven public operations are described in the [API guide](api.md). The package root also exports TypeScript contracts. Internal modules are not public entry points.

```mermaid
flowchart LR
    H["History, policy, clock"] --> V["Validate"]
    V --> R["Reconcile"]
    R --> S["Practice schedule"]
    R --> C["Optional readiness"]
    S --> P["Review result"]
    C --> P
    P --> D["Due ranking"]
    P --> E["Explanation"]
```

Reconciliation validates event identities, applies controls in durable sequence order and sorts surviving observations for replay. The scheduling layer computes due dates and support recommendations. Candidate readiness uses only surviving credited evidence and the optional eligibility policy. Ranking checks a compatible current projection; explanation reads reason codes without rerunning the scheduler.

## Module boundaries

| Module                               | Responsibility                                            |
| ------------------------------------ | --------------------------------------------------------- |
| `src/index.ts`                       | Explicit public exports                                   |
| `src/contracts/` and `src/errors.ts` | Versioned data shapes and safe diagnostics                |
| `src/validation/`                    | Closed schemas, input bounds and compatibility checks     |
| `src/time/`                          | Checked elapsed and local-calendar arithmetic             |
| `src/events/`                        | Canonical identity, ordering and lifecycle resolution     |
| `src/replay/`                        | Reconciliation, watermark and public replay orchestration |
| `src/scheduling/`                    | Practice transitions and interval arithmetic              |
| `src/readiness/`                     | Eligible-only qualification and streak aggregation        |
| `src/priority/`                      | Relation validation and deterministic due ranking         |
| `src/explanation/`                   | Fixed reason codes and lifecycle explanations             |

The core is synchronous and does not mutate caller inputs. Lower layers do not import public orchestration or the root entry. Time arithmetic uses the supplied clock and calendar profile, without reading the environment or system timezone data. The runtime has no external dependencies, filesystem or network access.

## Data and authority

```mermaid
flowchart LR
    H["Host history"] --> R["Reconcile"]
    R --> P["Practice and credited observations"]
    R --> E["Credited evidence"]
    P --> S["Practice projection"]
    E --> C["Candidate projection"]
```

Practice and admitted evidence both influence the practice schedule. Only credited observations can satisfy the eligibility policy. A candidate result is advisory. The host authenticates evidence and scope, maintains complete history, handles storage and physical erasure, rejects stale generations and makes official decisions.

## Integration

Use the [integration guide](integration.md) to connect Retention to an application. See [events](events.md), [policies](policies.md), [replay](replay.md) and [due ranking](priority.md) for the behavior of each operation. The [development guide](development.md) covers the test suites, build and architecture checks.

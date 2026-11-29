# API

Import from `@0xbuff/retention`. The root exports seven synchronous operations and their contract types; internal paths are not public.

| Operation                                                          | Result                                               |
| ------------------------------------------------------------------ | ---------------------------------------------------- |
| `validatePolicy(policy)`                                           | Validated policy                                     |
| `validateEvents(scopeId, events)`                                  | Validated distinct events                            |
| `rebuildReview(policy, scopeId, events, nowMs)`                    | Complete review result                               |
| `advanceReview(policy, scopeId, identity, prior, appended, nowMs)` | Rebuilt review after prefix verification             |
| `evaluateReadiness(policy, scopeId, conceptId, events, nowMs)`     | Candidate projection or null                         |
| `scheduleDue(policy, scopeId, review, nowMs, relations?, limit?)`  | Ranked due recommendations                           |
| `explainReview(review)`                                            | Structured practice, candidate and lifecycle reasons |

Inputs are inert JSON data. Every operation returns `Result<T>`: either `{ ok: true, value }` or `{ ok: false, errors }`. Treat errors as stable codes and safe field names, not user-facing prose. No operation accepts an implicit clock, and no success authenticates evidence.

See [policies](policies.md), [events](events.md), [replay](replay.md) and [due ranking](priority.md) for the input shapes, failure semantics and bounds.

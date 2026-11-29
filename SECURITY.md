# Security policy

Report vulnerabilities involving malformed event or policy acceptance, cross-scope disclosure, correction or deletion bypass, stale-history resurrection, practice being treated as credited evidence, unsafe diagnostics, unbounded resource use or compromised package contents.

## Supported versions

Maintainers prioritize reproducible reports against the latest published version and current source. See [releases](https://github.com/0xbuffdev/retention/releases) for published versions. There is no fixed response time, backport schedule or bug bounty.

## Reporting a vulnerability

Use GitHub's [private vulnerability reporting](https://github.com/0xbuffdev/retention/security/advisories/new) if enabled. Otherwise, open a non-sensitive issue requesting a confidential reporting route. Do not publish exploit details, credentials, learner records or protected evidence.

Include the affected commit or version, a minimal synthetic reproduction, what you expected to happen, what happened and the impact. Allow maintainers to investigate before disclosing details publicly.

## Integration responsibilities

The host authenticates evidence and scope, supplies a trustworthy clock and complete history, manages persistence and physical erasure, rejects obsolete generations and makes official academic decisions. Retention validates bounded inert data and calculates advisory results. Canonical identities and watermarks establish content identity only. The validator expects inert data and cannot sandbox hostile JavaScript objects. Hosts must bound untrusted serialized input size and shape before materializing it. Retention checks schema and traversal limits, but JavaScript own-key enumeration can allocate according to the width of an already-materialized malformed object. See [policy validation](docs/policies.md) for this resource boundary.

See [architecture](docs/architecture.md).

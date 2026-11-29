# Security policy

Report vulnerabilities involving malformed event or policy acceptance, cross-scope disclosure, correction or deletion bypass, stale-history resurrection, practice being treated as credited evidence, unsafe diagnostics, unbounded resource use or compromised package contents.

## Supported versions

Retention is in development and has no supported published release. Maintainers prioritize reproducible reports against current source. No fixed response time, backport schedule or bug bounty is promised.

## Reporting a vulnerability

Use GitHub's [private vulnerability reporting](https://github.com/0xbuffdev/retention/security/advisories/new) if enabled. Otherwise, open a non-sensitive issue requesting a confidential reporting route. Do not publish exploit details, credentials, learner records or protected evidence.

Include the affected commit or version, a minimal synthetic reproduction, expected and observed behavior, and impact. Allow maintainers to investigate before disclosing details publicly.

## Integration responsibilities

The host authenticates evidence and scope, supplies a trustworthy clock and complete history, manages persistence and physical erasure, rejects obsolete generations and makes official academic decisions. Retention validates bounded inert data and calculates advisory results. Canonical identities and watermarks do not authenticate records; validation is not a sandbox for hostile JavaScript objects.

See [architecture](docs/architecture.md).

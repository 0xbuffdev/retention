# Contributing

Retention welcomes reproducible bug reports, documentation corrections and technical proposals. Discuss public contract or architecture changes before implementation. Follow the [security policy](SECURITY.md) for confidential reports.

## Development

Install Node.js 24+ and pnpm 11.2.2, then run:

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm check
```

Use a focused branch and add reproducible positive, negative and boundary tests. The check runs architecture, TypeScript, Biome, Vitest and distribution verification. See [development](docs/development.md) and [repository instructions](AGENTS.md).

## Pull requests

Explain intended behavior, relevant ticket or issue, requirement coverage and checks. Record the tested commit and anything not run. Use synthetic data and preserve the independent deterministic core. Contract changes require maintainer approval.

## Source rights

Licensing and contributor rights remain pending maintainer approval. Do not submit material you lack permission to distribute. Public repository access does not establish an open-source license grant. See [source rights](docs/source-rights.md).

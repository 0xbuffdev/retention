# Contributing

Retention welcomes reproducible bug reports, documentation corrections and technical proposals. Open an issue before changing a public contract or the architecture. Follow the [security policy](SECURITY.md) for confidential reports.

## Development

Install Node.js 24+ and pnpm 11.2.2, then run:

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm check
```

Use a focused branch and add reproducible positive, negative and boundary tests. The check covers architecture, TypeScript, Biome, Vitest, the build and independent packed consumers. See [development](docs/development.md) and [repository instructions](AGENTS.md).

## Pull requests

Explain the change and link the relevant issue. Record the tested commit, checks and anything you could not run. Use synthetic learner data and keep private material out of public changes. Preserve the independent, deterministic core and its zero runtime dependencies. Contract changes require maintainer approval.

## Source rights

Contributions intentionally submitted for inclusion follow Section 5 of the [Apache License 2.0](LICENSE), unless explicitly stated otherwise or covered by a separate agreement. Do not submit material you lack permission to distribute. See [source rights](docs/source-rights.md).

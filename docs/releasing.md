# Release policy

The first candidate is `@0xbuff/retention@0.0.1`. The manifest targets public npm access. No automatic publication workflow is configured.

## Verify the candidate

From a clean checkout with Node.js 24 and pnpm 11.2.2:

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm check
```

The package check packs the built files with npm, checks the exact archive allowlist and integrity, and installs the tarball offline outside the checkout. It compiles and executes a TypeScript consumer and the README quick start against the installed root export. It rejects unexpected files, runtime dependencies, install hooks and external module imports.

On Linux with Chromium or Google Chrome installed, set `RETENTION_BROWSER` to the browser executable before running the checks. CI exercises the same installed module in Chromium over a loopback-only HTTP server, with a content security policy blocking external resources. Record the actual browser version. Browser compatibility claims are limited to tested versions.

CI retains the tested tarball and an evidence record (source SHA, archive SHA-256 and SHA-512 integrity, runtime versions, file list and consumer checks). The artifact is the candidate; rebuilding later creates a new candidate requiring verification.

## Release approval

Before accepting a candidate, review all library acceptance cases, the exact source, the package artifact, security and source rights. Record verified runtime versions and limitations. Confirm ownership and contributor rights, license and notices, registry scope access and version availability. The maintainer must authorize publication separately. CI never publishes, tags or signs a release.

Host admission, authorization, grade invariance, deletion, delivery and stale-generation tests belong to a later integration.

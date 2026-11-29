# Releasing Retention

Retention is published as [`@0xbuff/retention`](https://www.npmjs.com/package/@0xbuff/retention). Releases use Semantic Versioning. Pin tested versions before 1.0.0. Maintainers publish approved archives through npm; CI does not publish automatically.

## Prepare a release

Update the package version and move the relevant Unreleased changelog entries into a dated section. Review the changes, contributor rights and required notices. From a clean checkout with Node.js 24 and pnpm 11.2.2:

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm check
```

## Verify the candidate

The package check packs the built files with npm, checks the exact archive allowlist and integrity, and installs the tarball offline outside the checkout. It compiles and executes a TypeScript consumer and the README quick start against the installed root export. It rejects unexpected files, runtime dependencies, install hooks and external module imports.

On Linux with Chromium or Google Chrome installed, set `RETENTION_BROWSER` to the browser executable before running the checks. CI exercises the same installed module in Chromium over a loopback-only HTTP server, with a content security policy blocking external resources. Record the actual browser version. Browser compatibility claims are limited to tested versions.

CI retains the tested tarball and `evidence.json` for the exact commit and workflow attempt. The archive must contain seven files:

- `package.json`, `README.md`, `CHANGELOG.md`
- `LICENSE`, `COPYRIGHT.md`
- `dist/index.js`, `dist/index.d.ts`

Compare the source SHA, archive SHA-256, npm SHA-512 integrity, byte count, file list and consumer results. Download both CI archives and check that their digests match. Publish the archive that passed these checks. A new build produces another candidate and requires its own verification.

## Release approval

Before accepting a candidate, review the changed behavior, applicable acceptance tests, exact source, package contents and security. Record verified runtime versions and limitations. Confirm ownership and contributor rights, license and notices, registry scope access and version availability. Obtain explicit maintainer approval for the source commit, successful CI run and verified archive digest before publishing. CI never publishes, tags or signs a release.

Applications are responsible for testing admission, authorization, grade invariance, deletion, delivery and stale-generation rejection in their own integrations.

## Publish and verify

Publish the approved tarball through an authenticated npm account with public access and scripts disabled. If npm stages the package, inspect the staged version and approve it with the required authentication. Do not rebuild or republish while approval is pending. After publication, compare `npm view @0xbuff/retention@<version> dist.integrity` with the candidate evidence, then install the exact version in a temporary consumer outside the checkout and import the root API. Keep the verified source commit, artifact digest and registry integrity in the release record. Tag the source of the published artifact, not a subsequent documentation-only commit.

## Correct a published release

Published versions cannot be overwritten. If a release is defective, notify consumers and publish a reviewed correction. Obtain maintainer approval for deprecation or dist-tag changes. Follow the [security policy](../SECURITY.md) for confidential reports.

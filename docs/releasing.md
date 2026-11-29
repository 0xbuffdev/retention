# Releasing Retention

Retention is published as [`@0xbuff/retention`](https://www.npmjs.com/package/@0xbuff/retention). Releases use Semantic Versioning. Pin tested versions before 1.0.0. A protected manual workflow stages the approved archive using npm trusted publishing. A maintainer approves publication separately.

## Prepare a release

Update the package version and move the relevant Unreleased changelog entries into a dated section. Review the changes, contributor rights and required notices. From a clean checkout with Node.js 24 and pnpm 11.2.2:

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm check
```

On Ubuntu, run `pnpm check:release-preflight` with Bash, jq, OpenSSL and GNU tar/coreutils. The tests use synthetic archives and stubbed GitHub and npm commands; they do not contact npm or stage a package.

## Verify the candidate

The package check packs the built files with npm, checks the exact archive allowlist and integrity, and installs the tarball offline outside the checkout. It compiles and executes a TypeScript consumer and the README quick start against the installed root export. It rejects unexpected files, runtime dependencies, install hooks and external module imports.

On Linux with Chromium or Google Chrome installed, set `RETENTION_BROWSER` to the browser executable before running the checks. CI exercises the same installed module in Chromium over a loopback-only HTTP server, with a content security policy blocking external resources. Record the actual browser version. Browser compatibility claims are limited to tested versions.

CI retains the tested tarball and `evidence.json` for the exact commit and workflow attempt. The archive must contain seven files:

- `package.json`, `README.md`, `CHANGELOG.md`
- `LICENSE`, `COPYRIGHT.md`
- `dist/index.js`, `dist/index.d.ts`

Compare the source SHA, archive SHA-256, npm SHA-512 integrity, byte count, file list and consumer results. Download both CI archives and check that their digests match. Publish the archive that passed these checks. A new build produces another candidate and requires its own verification.

## Release approval

Before accepting a candidate, review the changed behavior, applicable acceptance tests, exact source, package contents and security. Record verified runtime versions and limitations. Confirm ownership and contributor rights, license and notices, registry scope access and version availability. Run the read-only Release candidate audit workflow and review the registry version check and locked dependency audit. Confirm the version is not already staged or published using the authenticated npm account. Obtain explicit maintainer approval for the current main commit, successful main quality run and verified archive digest. CI does not directly publish, tag or sign a release.

Applications are responsible for testing admission, authorization, grade invariance, deletion, delivery and stale-generation rejection in their own integrations.

## Stage with trusted publishing

The Stage npm package workflow runs manually on main. It uses the protected `npm-stage` environment and GitHub Actions OIDC. It verifies the successful main quality run, downloads the exact Ubuntu archive, checks the evidence, browser result, package metadata and archive digest, then rechecks main and the digest immediately before staging. It does not build or directly publish.

1. Configure the GitHub environment `npm-stage` for main only, require reviewers and disable administrator bypass. Prevent self-review when a separate reviewer is available.
2. Configure [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/) for `0xbuffdev/retention`, workflow `release.yml`, environment `npm-stage`. Allow staging only; disable direct publishing and dist-tag management. Do not store an npm token in CI.
3. Set environment variables `RETENTION_STAGE_COMMIT`, `RETENTION_STAGE_RUN_ID` and `RETENTION_STAGE_SHA256` to the approved main commit, quality run ID and archive SHA-256. Both CI archives must match. If an attempt lacks either archive after a partial rerun, rerun all quality jobs before approving.
4. Dispatch the workflow with the approved run ID and approve the environment deployment. Inspect the staged version and compare its tarball digest to the approved archive.
5. With explicit publication approval, approve the staged version through npm using the required interactive authentication. Clear the approval variables when finished.

## Verify publication

Download the public registry tarball and compare its SHA-256 with the approved archive. Check the registry version, dist-tag, integrity, signatures and available build provenance. Install the exact version with scripts disabled in a temporary ESM project outside the checkout and import the root API. Run the quick start against the installed package. Record the verified source commit, artifact digest, registry integrity and consumer results. Create the authorized tag and GitHub release for that source commit, not a later documentation change.

## Correct a published release

Published versions cannot be overwritten. If a release is defective, notify consumers and publish a reviewed correction. Obtain maintainer approval for deprecation or dist-tag changes. Follow the [security policy](../SECURITY.md) for confidential reports.

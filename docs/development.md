# Development

Use Node.js 24+ and pnpm 11.2.2, as pinned in the package manifest. All five development dependencies stay outside the runtime package.

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm check
```

| Command                   | Purpose                                                      |
| ------------------------- | ------------------------------------------------------------ |
| `pnpm check:architecture` | Check source imports, layer boundaries and cycles.           |
| `pnpm typecheck`          | Strict TypeScript check for source, tests and configuration. |
| `pnpm check:style`        | Non-mutating Biome checks.                                   |
| `pnpm format`             | Apply Biome formatting.                                      |
| `pnpm test`               | Run Vitest tests; an empty suite fails.                      |
| `pnpm test:watch`         | Watch tests during development.                              |
| `pnpm build`              | Build ESM and declarations and verify distribution.          |
| `pnpm verify:dist`        | Check existing distribution and root exports.                |
| `pnpm check`              | Run all currently configured quality checks.                 |

CI runs the same commands on Ubuntu and Windows. The export-boundary test checks that the entry point exposes only implemented operations. Update its expected export list as approved operations are implemented; do not remove the boundary test.

The source build targets ES2022, with no Node ambient types or DOM APIs. Test and build tools may use Node APIs. The root export map must match emitted files. The build emits only ESM and declarations, without source maps. Do not edit generated distribution files.

The compatibility target is Node.js 24 or later and ES2022-capable browsers (initial verification targets: Chromium 109+, Firefox 115+, Safari 16.4+). Browser support is not verified yet.

Release-candidate work includes exact archive verification, independent browser and Node consumers, and security and source-rights checks. Passing foundation checks does not establish runtime support or release readiness.

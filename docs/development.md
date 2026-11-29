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
| `pnpm check`              | Run quality checks, build and packed consumer verification.                 |

CI runs the same commands on Ubuntu and Windows. The export-boundary test checks that the entry point exposes only implemented operations. Update its expected export list as approved operations are implemented; do not remove the boundary test.

The source build targets ES2022, with no Node ambient types or DOM APIs. Test and build tools may use Node APIs. The root export map must match emitted files. The build emits only ESM and declarations, without source maps. Do not edit generated distribution files.

The build targets ES2022. CI checks Node.js 24 on Ubuntu and Windows, and runs a packed consumer in the installed Chromium browser on Ubuntu. See exact run evidence for browser versions; older Chromium, Firefox and Safari versions have not been established by these checks.

Run `pnpm verify:package` after building to verify the exact tarball and independent offline Node/TypeScript consumer. Set `RETENTION_BROWSER` to a Chromium executable on Linux to exercise the browser consumer too. See [release policy](releasing.md) for evidence and approval gates.

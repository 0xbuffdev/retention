# Development

Use Node.js 24+ and pnpm 11.2.2, as pinned in the package manifest. Development tools are not runtime library dependencies.

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm check
```

| Command | Purpose |
| --- | --- |
| `pnpm check:architecture` | Check source imports, layer boundaries and cycles. |
| `pnpm typecheck` | Strict TypeScript check for source, tests and configuration. |
| `pnpm check:style` | Non-mutating Biome checks. |
| `pnpm format` | Apply Biome formatting. |
| `pnpm test` | Run Vitest tests; an empty suite fails. |
| `pnpm test:watch` | Watch tests during development. |
| `pnpm build` | Build ESM and declarations and verify distribution. |
| `pnpm verify:dist` | Check existing distribution and root exports. |
| `pnpm check` | Run all currently configured quality checks. |

CI runs the same frozen install and quality command on Ubuntu and Windows. The initial test establishes that the public entry does not expose unimplemented operations. Update its expected export list as approved operations are implemented; do not remove the boundary test.

The source build targets ES2022, with no Node ambient types or DOM APIs. Test and build tools may use Node APIs. The root export map must match emitted files. Do not edit generated distribution files.

Exact packed-artifact verification, independent browser and Node consumers, security and source-rights gates belong to release-candidate work. Foundation checks do not establish runtime support or release readiness.

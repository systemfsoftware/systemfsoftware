# @systemfsoftware/cell-compiler

Compile pure `Workflow.make` decisions into deterministic ESM and a versioned manifest. Discovery follows TypeScript symbols, not filename suffixes: a decision, its schemas, pure helpers, and its shell may share one source file.

The manifest distinguishes `decision`, `shell`, and `process` markers. Only validated decision declarations and their transitive pure dependencies are emitted. Shell and process implementations stay outside the pure artifact. Every diagnostic includes a rule identifier, source location, and concrete replacement.

## Compile a project

```ts compiler-readme
import { compileProject } from '@systemfsoftware/cell-compiler'
import { fileURLToPath } from 'node:url'

export const compileReadmeExample = compileProject({
  tsconfigPath: fileURLToPath(new URL('./two-roots/tsconfig.json', import.meta.url)),
})
```

The result is `Compiled` with emitted artifacts and a `cell-compiler/v2` manifest, or `Failed` with diagnostics and no manifest. Identical inputs produce identical artifacts and marker identities.

## Consumers

- Import the emitted decision directly in tests; do not resolve it through package self-reference.
- Pass the manifest to `sharedConfig(manifest)` from `@systemfsoftware/stryker-config` to mutate exactly the emitted decision files.
- Use `@systemfsoftware/cell-compiler/vite` for direct, development, and production-build parity.

Approved external references are Effect and `@systemfsoftware/effect-cell-types` exports plus benign globals. Other foreign imports fail with `unapproved-import`; declaration files are never traversed for emission.

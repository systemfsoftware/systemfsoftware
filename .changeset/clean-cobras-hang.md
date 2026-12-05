---
"@systemfsoftware/oxlint-plugin-effect-schema": minor
---

A `*.schema.ts` file may now import Effect's `Runtime` to set `Runtime.errorExitCode` or `Runtime.errorReported` on an error class, so a `Schema.TaggedError` can choose its process exit code. `schema-file-imports-pure-modules-only` accepts `import { Runtime } from 'effect'`, `import * as Runtime from 'effect/Runtime'` and named imports of those two markers, and still reports any other use of `Runtime`.

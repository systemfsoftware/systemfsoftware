---
"@systemfsoftware/oxlint-plugin-effect-schema": minor
---

A `*.schema.ts` file may now import Effect's `Runtime` to set `Runtime.errorExitCode` or `Runtime.errorReported` on an error class, so a `Schema.TaggedError` can choose its process exit code. `schema-file-imports-pure-modules-only` accepts `import { Runtime } from 'effect'`, `import * as Runtime from 'effect/Runtime'` and named imports of those two markers, and still reports any other use of `Runtime`, including a `Runtime` binding that is imported but never used; a use in a type position (`typeof Runtime.errorExitCode`) is not reported. The rule now also judges `import X = require('...')` in a schema file by the same rules as an `import`, and reports a dynamic `import('effect')` or `require('effect')`, because the names it reaches cannot be read from the call; both previously passed unreported.

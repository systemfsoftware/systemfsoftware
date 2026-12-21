---
"@systemfsoftware/stryker-config": minor
---

`sharedConfig.mutate` now contains the source files discovered structurally from `Workflow.make` and `Machine.define` constructor imports under `src/` instead of a `*.workflow.ts` glob. A config load fails when discovery finds no constructor boundary instead of running an empty mutation set.

---
"@systemfsoftware/oxlint-plugin-dmmf-workflow": major
---

The plugin now ships `workflow-decides-something`, enabled in `configs.recommended`: a `Workflow.make` with `error` set to `Schema.Never` is refused when its decision has one possible outcome (a list is judged by its element), two empty outcomes (a boolean), or one empty outcome of two (an `Option`). Outcome classes are read in the same file or an imported relative schema module, and what cannot be resolved is not reported. Each message names the replacement — a plain function, a predicate returning `boolean`, or `Option` — and lists the outcome names found. Test files and in-source `import.meta.vitest` blocks are out of scope.

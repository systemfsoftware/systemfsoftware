---
"@systemfsoftware/oxlint-plugin-test-discipline": minor
---

`workflow-property-subject` accepts the `decide` of a workflow imported from a `*.workflow.ts` module, as in `subject: settle.decide`. A decision made with `@systemfsoftware/effect-machine` is an object, so its property tests could not pass this rule. A `decide` that belongs to a value from any other file is still reported.

---
"@systemfsoftware/effect-cell-types": minor
---

`Workflow.make` now accepts the plain `{ command, decision, error, decide }` contract and returns a branded decision object with `decide`; instrumentation maps, encoding-service constraints and decision-family brands are no longer required.

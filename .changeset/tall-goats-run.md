---
"@systemfsoftware/effect-cell-types": major
---

Delete `Cell.orElse` and `Cell.match`. Turning a failure into a value is a decision: capture the fallible read with `Effect.result` in `read` and decide on the result inside `Workflow.make`.

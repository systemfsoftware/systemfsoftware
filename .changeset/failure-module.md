---
"@systemfsoftware/effect-machine": minor
---

Add `Failure` for failures that travel as typed errors and invariants that die as fatal defects: declare a defect with `Failure.Defect`, raise it with `Failure.die`, wrap a port failure with its cause through `Failure.wrap`, and let acceptable work report once at Warn through `Failure.bestEffort` or `Failure.bestEffortOr`.

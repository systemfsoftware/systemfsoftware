---
"@systemfsoftware/effect-machine": minor
---

Add `Failure` for failures that travel as typed errors and invariants that die as fatal defects: declare a defect with `Failure.Defect`, raise it with `Failure.die`, wrap a port failure with its cause through `Failure.wrap`, let acceptable work report once at Warn with its step name through `Failure.bestEffort('operation')(effect)` or `Failure.bestEffortOr('operation', fallback)(effect)`, and encode plain JSON values as text with `Failure.encodeJson`.

---
"@systemfsoftware/effect-machine": minor
---

First release. `Machine` builds and runs typed state machines for Effect programs that wait on timers, tasks, events or a saved snapshot, and `Workflow` makes the pure decisions that move them.

It replaces `@systemfsoftware/effect-cell-types`, which gets no further releases. `Workflow.make` moves here and returns an object: call `workflow.decide(command)` instead of `workflow(command)`. Commands can be any schema, and the instrumentation exports are gone. `Cell`, `Sandwich`, `Blueprint` and `Handle` have no replacement; write plain Effect programs and services.

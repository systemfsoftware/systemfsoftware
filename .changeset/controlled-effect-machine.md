---
"@systemfsoftware/effect-machine": minor
---

First release. `Machine` runs Effect programs that wait on timers, work or events. One pure `decide` function chooses every next step, each step is saved before its work starts, and a program that dies carries on from the last saved step with the same idempotency key. `Workflow` makes pure decisions that need no machine.

It replaces `@systemfsoftware/effect-cell-types`, which gets no further releases. `Workflow.make` moves here and returns an object: call `workflow.decide(command)` instead of `workflow(command)`. Commands can be any schema, and the instrumentation exports are gone. `Cell`, `Sandwich`, `Blueprint` and `Handle` have no replacement; write plain Effect programs and services.

---
"@systemfsoftware/effect-machine": minor
---

First release. `Machine` runs Effect programs that wait on outside work, signals or deadlines: `Machine.Service` methods run only inside a machine, `Machine.work` does bounded work and decodes its answer, `Machine.wait` waits for signals or a deadline, and `Machine.make` builds the complete machine passed to `Machine.run`. Every state, handler case, deadline, transition, input and service is checked by the compiler. `Workflow` makes pure decisions that need no machine.

It replaces `@systemfsoftware/effect-cell-types`, which gets no further releases. `Workflow.make` moves here and returns an object: call `Workflow.decide(workflow, command)` in an Effect, or `workflow.decide(command)` synchronously for tests and library internals. Commands can be any schema, and classes may declare labelled fields through `Workflow.InstrumentationBrand`. `Cell`, `Sandwich`, `Blueprint` and `Handle` have no replacement; write plain Effect programs and services.

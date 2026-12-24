# @systemfsoftware/effect-machine

## 0.1.0-beta.0

### Minor Changes

- First release. `Machine` runs Effect programs that wait on outside work, signals or deadlines: `Machine.Service` methods run only inside a machine, `Machine.work` does bounded work and decodes its answer, `Machine.wait` waits for signals or a deadline, and `Machine.make` builds the complete machine passed to `Machine.run`. Every state, handler case, deadline, transition, input and service is checked by the compiler. `Workflow` makes pure decisions that need no machine.

  It replaces `@systemfsoftware/effect-cell-types`, which gets no further releases. `Workflow.make` moves here and returns an object: call `workflow.decide(command)` instead of `workflow(command)`. Commands can be any schema, and the instrumentation exports are gone. `Cell`, `Sandwich`, `Blueprint` and `Handle` have no replacement; write plain Effect programs and services.

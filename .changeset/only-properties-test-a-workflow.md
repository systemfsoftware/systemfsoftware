---
"@systemfsoftware/effect-machine": minor
"@systemfsoftware/module-check": minor
---

**Breaking:** nothing can call a workflow any more. `workflow.decide(command)` is gone, so a plain test of a decision does not compile. Name the workflow as the `subject` of a property, `it.prop(name, { of: [Command], subject: workflow }, (decide, [command]) => ...)`, and `@systemfsoftware/vitest` 4.6 or later hands over the function. Write `subject: workflow` where a property had `subject: workflow.decide`.

The module check now refuses `Workflow.decide` in test code, and accepts a workflow as the `subject` of a property or a law. To test an operation, run the operation.

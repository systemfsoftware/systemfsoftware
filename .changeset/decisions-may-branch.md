---
"@systemfsoftware/oxlint-plugin-dmmf-workflow": minor
---

`make-body-purity` no longer limits how a decision branches. `if`, `? :`, `&&`, `||`, `switch` and loops are allowed in a `Workflow.make` body. I/O, module state, mutable locals, unresolved names and calls to imported code are still refused, inside a branch as well. The `controlFlowBanned` message is removed.

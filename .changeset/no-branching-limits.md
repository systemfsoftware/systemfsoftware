---
"@systemfsoftware/oxlint-plugin-dmmf-workflow": minor
"@systemfsoftware/oxlint-config-dmmf": minor
"@systemfsoftware/oxlint-config-recommended": minor
---

The shared lint presets and the workflow purity rule no longer limit how much a function branches, workflow files included.

- `make-body-purity` allows `if`, `? :`, `&&`, `||`, `switch` and loops in a `Workflow.make` decision body. I/O imports and globals, module state, mutable locals and unresolved names are still refused, inside a branch as well. The `controlFlowBanned` message is removed.
- `oxlint-config-dmmf` and `oxlint-config-recommended` no longer set oxlint's `complexity` rule, in `*.workflow.ts` or anywhere else under `src/`.
- To keep a complexity limit, set `complexity` in your own config. A comment that switches `complexity` off no longer does anything and can be deleted.

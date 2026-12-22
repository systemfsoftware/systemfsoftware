---
"@systemfsoftware/effect-cell-types": major
---

`Workflow.make` now returns a branded decision object with `.decide` instead of a callable function. Plain schemas are accepted alongside schema classes; class instrumentation metadata is no longer read, while the decision-family, tagged-outcome and error-channel laws remain enforced. Command schemas may require encoding services but not decoding services, because `.decide` is synchronous and has no service-requirement channel. Migrate direct workflow calls from `workflow(command)` to `workflow.decide(command)`. The `Cell`, `Sandwich`, `Blueprint` and `Handle` namespaces are removed. Use plain Effect programs for composition and lifecycle; `Workflow` remains only the pure decision contract.

---
title: Architectural enforcement follows constructor and execution relationships through the module graph, never filenames
applies_when:
  - adding or reviewing a lint rule for workflows, machines, entrypoints or Effect execution
  - selecting files for mutation testing
  - resolving an imported helper, re-export or directory barrel
tags: [lint, module-graph, entrypoint, mutation, imports]
---

Select controlled code by resolved `Workflow.make`, `Machine.define` and controlled-runner relationships, not by `.workflow`, `.schema`, `main.ts`, `test` or any other path suffix. Follow relative imports, workspace imports, re-exports and directory barrels with cycle and depth guards. An unresolved dynamic import or module resolution failure fails closed when the rule requires a whole-program answer.

Apply purity and fusion checks to helpers transitively reachable from a decision or task, including imported helpers. Apply execution and provisioning checks from the controlled constructor or runner to its local execution closure. Keep unrelated plain Effects valid.

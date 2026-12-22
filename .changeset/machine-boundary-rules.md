---
"@systemfsoftware/oxlint-plugin-dmmf-workflow": major
---

Replaces filename- and suffix-keyed workflow rules with structural rules for fused machine reads, direct Effect execution in controlled programs, and ambient I/O in helpers called from a `Workflow.make` decision. Local imports, workspace packages, re-exports, directory barrels and literal dynamic imports are followed transitively, and a dynamic import that cannot be resolved inside a controlled program is reported. Naming-only rules and the workflow-only complexity override are removed.

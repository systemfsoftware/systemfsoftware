---
"@systemfsoftware/alchemy-stack-layer": patch
"@systemfsoftware/effect-cell-types": patch
"@systemfsoftware/effect-spec-runtime": patch
"@systemfsoftware/effect-gherkin-spec": patch
"@systemfsoftware/trace-spec": patch
"@systemfsoftware/vitest": patch
---

Adopt the newly enabled recommended Oxlint checks: construct Effect Schema classes with `.make`, name Effect service and error keys by their module path, and avoid async functions. Exported names, types and runtime behavior are unchanged.

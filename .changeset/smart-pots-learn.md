---
"@systemfsoftware/alchemy-stack-layer": patch
"@systemfsoftware/effect-spec-runtime": patch
"@systemfsoftware/trace-spec": patch
"@systemfsoftware/vitest": patch
---

Adopt the newly enabled recommended Oxlint checks: construct Effect Schema classes with `.make`, name Effect service and error keys by their module path, and avoid async functions. Service keys and error tags produced from module paths now use the module-qualified form, including the exported `PropertyConfig` service key (`@systemfsoftware/vitest/config/PropertyConfig`) and `Observation` service key (`@systemfsoftware/trace-spec/Observation.service/Observation`); update any code that matches the old key strings.

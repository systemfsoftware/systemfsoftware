---
"@systemfsoftware/tsconfig": minor
"@systemfsoftware/alchemy-stack-layer": patch
"@systemfsoftware/conformance-spec": patch
"@systemfsoftware/differential-spec": patch
"@systemfsoftware/effect-cell-types": patch
"@systemfsoftware/effect-gherkin-spec": patch
"@systemfsoftware/effect-schema-discovery": patch
"@systemfsoftware/effect-schema-law": patch
"@systemfsoftware/effect-schema-recursion-budget": patch
"@systemfsoftware/effect-schema-vite": patch
"@systemfsoftware/effect-sim-kernel": patch
"@systemfsoftware/effect-spec-runtime": patch
"@systemfsoftware/omp-typescript-discipline": patch
"@systemfsoftware/oxlint-config-cell-architecture": patch
"@systemfsoftware/oxlint-config-dmmf": patch
"@systemfsoftware/oxlint-config-recommended": patch
"@systemfsoftware/oxlint-config-rule-authoring": patch
"@systemfsoftware/oxlint-plugin-cell-architecture": patch
"@systemfsoftware/oxlint-plugin-dmmf-workflow": patch
"@systemfsoftware/oxlint-plugin-effect-platform": patch
"@systemfsoftware/oxlint-plugin-test-discipline": patch
"@systemfsoftware/stryker-config": patch
"@systemfsoftware/trace-spec": patch
"@systemfsoftware/trace-taxonomy": patch
"@systemfsoftware/tsdown-config": patch
"@systemfsoftware/vitest": patch
"@systemfsoftware/vitest-config": patch
---

The Effect presets list every rule `@effect/tsgo` 0.70 ships. A rule missing from a preset fell back to its upstream default, and `unstableApiUsage` defaulted to `warning`, which fails the `effect-tsgo` exit code on every use of an Effect 4 platform module. The rules that default to warning or error are now `error`, and suggestion-level hints are `off`. `allowedUnstableApis` names the Effect 4 platform subtrees, so `unstableApiUsage` fails only on unstable APIs outside them.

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

The Effect presets set `ignoreEffectErrorsInTscExitCode` and `ignoreEffectWarningsInTscExitCode`, so Effect diagnostics still print in `tsc` output and editors but no longer fail the `tsc` exit code. Effect rules are enforced by Oxlint's `effecttsgo` rules, whose severities the Oxlint presets set; a typecheck no longer enforces a second, separately configured copy of them.

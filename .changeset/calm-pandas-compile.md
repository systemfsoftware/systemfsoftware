---
"@systemfsoftware/cell-compiler": minor
"@systemfsoftware/effect-sim-kernel": none
"@systemfsoftware/oxlint-config-cell-architecture": none
"@systemfsoftware/oxlint-config-dmmf": none
"@systemfsoftware/oxlint-config-rule-authoring": none
"@systemfsoftware/oxlint-plugin-cell-architecture": none
"@systemfsoftware/oxlint-plugin-dmmf-workflow": none
"@systemfsoftware/oxlint-plugin-effect-schema": none
"@systemfsoftware/oxlint-plugin-test-discipline": none
"@systemfsoftware/tsdown-config": none
---

Compile project-wide workflow roots into deterministic ESM and a versioned manifest with stable workflow identities and input hashes.

Validate the complete reachable decision graph, including transitive helpers, local schema construction, schema provenance, and rejection diagnostics with source spans, symbol chains, rule identifiers, and replacements. Add the `@systemfsoftware/cell-compiler/vite` adapter for direct/build/development manifest parity and watch invalidation.

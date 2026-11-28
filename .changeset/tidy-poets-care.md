---
"@systemfsoftware/alchemy-stack-layer": patch
"@systemfsoftware/oxlint-plugin-dmmf-workflow": patch
"@systemfsoftware/oxlint-plugin-effect-platform": patch
"@systemfsoftware/oxlint-plugin-test-discipline": patch
"@systemfsoftware/oxlint-config-cell-architecture": patch
"@systemfsoftware/oxlint-config-dmmf": patch
"@systemfsoftware/oxlint-config-recommended": patch
"@systemfsoftware/vitest": patch
"@systemfsoftware/effect-schema-discovery": patch
"@systemfsoftware/effect-schema-vite": patch
"@systemfsoftware/effect-sim-kernel": patch
"@systemfsoftware/tsdown-config": patch
"@systemfsoftware/vitest-config": patch
"@systemfsoftware/stryker-config": patch
---

Declares the Node.js lines it supports in `engines.node`: 22, 24 and 26 and later, each from the lowest release its runtime dependencies accept. A package manager with engine checks enabled now warns or refuses on an unsupported Node.

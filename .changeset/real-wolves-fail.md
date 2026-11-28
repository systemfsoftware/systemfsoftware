---
"@systemfsoftware/oxlint-config-dmmf": major
"@systemfsoftware/oxlint-config-cell-architecture": major
---

Enables `@systemfsoftware/oxlint-plugin-effect-platform/node-runtime-needs-engines` at `error` on every file, and adds that plugin as a dependency. A package on this preset that imports a Node builtin or uses a Node global must declare `engines.node` (for example `"^22.12.0 || ^24.0.0 || >=26.0.0"`) in the change that takes this release.

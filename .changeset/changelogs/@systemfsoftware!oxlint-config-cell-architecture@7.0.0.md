# @systemfsoftware/oxlint-config-cell-architecture@7.0.0

Enables `@systemfsoftware/oxlint-plugin-effect-platform/node-runtime-needs-engines` at `error` on every file, and adds that plugin as a dependency. A package on this preset that imports a Node builtin or uses a Node global must declare `engines.node` (for example `"^22.12.0 || ^24.0.0 || >=26.0.0"`) in the change that takes this release.

Declares the Node.js lines it supports in `engines.node`: 22, 24 and 26 and later, each from the lowest release its runtime dependencies accept. A package manager with engine checks enabled now warns or refuses on an unsupported Node.

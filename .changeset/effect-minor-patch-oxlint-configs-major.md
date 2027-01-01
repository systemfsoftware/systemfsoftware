---
"@systemfsoftware/oxlint-config-cell-architecture": major
"@systemfsoftware/oxlint-config-dmmf": major
"@systemfsoftware/oxlint-config-recommended": major
"@systemfsoftware/oxlint-config-rule-authoring": major
---

Peer ranges now require `oxlint` `~1.99.0` (was `~1.93.0`). `oxlint-config-dmmf` and `oxlint-config-recommended` also require `oxlint-tsgolint` `7.1.2000` (was `7.0.2007`), and `oxlint-config-recommended` requires `@effect/tsgo` `^0.80.0` (was `^0.70.0`). A consumer still on `oxlint` 1.93–1.98, `oxlint-tsgolint` 7.0.2007, or `@effect/tsgo` 0.70 must install `oxlint` `~1.99.0`, and for `oxlint-config-recommended` also `oxlint-tsgolint` `7.1.2000` and `@effect/tsgo` `^0.80.0`. No published API changes.

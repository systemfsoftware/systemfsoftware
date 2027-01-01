# @systemfsoftware/oxlint-config-dmmf

## 7.0.0

### Major Changes

- Peer ranges now require `oxlint` `~1.99.0` (was `~1.93.0`). `oxlint-config-dmmf` and `oxlint-config-recommended` also require `oxlint-tsgolint` `7.1.2000` (was `7.0.2007`), and `oxlint-config-recommended` requires `@effect/tsgo` `^0.80.0` (was `^0.70.0`). A consumer still on `oxlint` 1.93–1.98, `oxlint-tsgolint` 7.0.2007, or `@effect/tsgo` 0.70 must install `oxlint` `~1.99.0`, and for `oxlint-config-recommended` also `oxlint-tsgolint` `7.1.2000` and `@effect/tsgo` `^0.80.0`. No published API changes.

### Patch Changes

- Rebuilt with updated development dependencies.

- Updated dependencies:
  - @systemfsoftware/oxlint-config-rule-authoring@4.0.0

## 6.0.4

### Patch Changes

- Refreshes dependency versions: Effect 4.2.2 and the `@effect` platform and OpenTelemetry packages 4.2. No published API changes.

- The Effect Schema rules now come from `@systemfsoftware/oxlint-plugin-effect-schema` 6.3, which is released from `systemfsoftware/effect-schema-law`. Its lint messages name the offending code and give a fix that compiles. Rule names, message IDs and options are unchanged.

- Resolve `@systemfsoftware/vitest-config` from its published package in `systemfsoftware/testing`. No API change.

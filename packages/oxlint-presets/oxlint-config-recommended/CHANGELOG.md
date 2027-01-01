# @systemfsoftware/oxlint-config-recommended

## 12.0.0

### Major Changes

- Peer ranges now require `oxlint` `~1.99.0` (was `~1.93.0`). `oxlint-config-dmmf` and `oxlint-config-recommended` also require `oxlint-tsgolint` `7.1.2000` (was `7.0.2007`), and `oxlint-config-recommended` requires `@effect/tsgo` `^0.80.0` (was `^0.70.0`). A consumer still on `oxlint` 1.93–1.98, `oxlint-tsgolint` 7.0.2007, or `@effect/tsgo` 0.70 must install `oxlint` `~1.99.0`, and for `oxlint-config-recommended` also `oxlint-tsgolint` `7.1.2000` and `@effect/tsgo` `^0.80.0`. No published API changes.

### Patch Changes

- Rebuilt with updated development dependencies.

- Updated dependencies:
  - @systemfsoftware/oxlint-config-cell-architecture@8.0.0
  - @systemfsoftware/oxlint-config-dmmf@7.0.0
  - @systemfsoftware/oxlint-config-rule-authoring@4.0.0

## 11.0.0

### Major Changes

- Enable `effecttsgo/new-schema-class`, `effecttsgo/deterministic-keys`, and `effecttsgo/async-function` at `error` in `libraryRules` and `entryRules`. Construct Effect Schema classes with `.make`, name Effect service and error keys by their module path, and replace `async` functions with Effect programs or explicit Promise chains; a repository that still uses a Schema class constructor, a non-deterministic key, or an async function now fails lint.

### Minor Changes

- The recommended config exports `libraryRules` and `entryRules`, the rule sets it applies to `**/src/**` and to tests, test types and examples, so a consumer can apply them to folders its own layout names, such as a stack's `host/` or `scripts/`.

### Patch Changes

- Refreshes dependency versions: Effect 4.2.2 and the `@effect` platform and OpenTelemetry packages 4.2. No published API changes.

- Resolve `@systemfsoftware/vitest-config` from its published package in `systemfsoftware/testing`. No API change.

- Keeps `effecttsgo/prefer-effect-number` and `effecttsgo/no-static-layer-on-service` off, so upgrading `@effect/tsgo` does not turn them on before the code is ready for them.

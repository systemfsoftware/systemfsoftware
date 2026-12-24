# @systemfsoftware/oxlint-config-recommended

## 11.0.0-beta.0

### Major Changes

- Enable `effecttsgo/new-schema-class`, `effecttsgo/deterministic-keys`, and `effecttsgo/async-function` at `error` in `libraryRules` and `entryRules`. Construct Effect Schema classes with `.make`, name Effect service and error keys by their module path, and replace `async` functions with Effect programs or explicit Promise chains; a repository that still uses a Schema class constructor, a non-deterministic key, or an async function now fails lint.

- The `test-file-outside-tests-dir` rule is removed and must be deleted from any configuration that names it.

### Minor Changes

- The recommended config exports `libraryRules` and `entryRules`, the rule sets it applies to `**/src/**` and to tests, test types and examples, so a consumer can apply them to folders its own layout names, such as a stack's `host/` or `scripts/`.

### Patch Changes

- Refreshes dependency versions: Effect 4.2.2 and the `@effect` platform and OpenTelemetry packages 4.2. No published API changes.

- Resolve `@systemfsoftware/vitest-config` from its published package in `systemfsoftware/testing`. No API change.

- Keeps `effecttsgo/prefer-effect-number` and `effecttsgo/no-static-layer-on-service` off, so upgrading `@effect/tsgo` does not turn them on before the code is ready for them.

- Updated dependencies:
  - @systemfsoftware/oxlint-config-cell-architecture@7.0.4-beta.0
  - @systemfsoftware/oxlint-config-dmmf@6.0.4-beta.0
  - @systemfsoftware/oxlint-config-rule-authoring@3.0.7-beta.0
  - @systemfsoftware/oxlint-plugin-effect-platform@3.0.4-beta.0
  - @systemfsoftware/oxlint-plugin-test-discipline@11.0.0-beta.0

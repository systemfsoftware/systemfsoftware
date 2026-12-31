# @systemfsoftware/oxlint-plugin-test-discipline

## 10.0.3

### Patch Changes

- The plugins no longer depend on Effect at runtime: the `effect` peer dependency is gone, each rule declares a plain JSON Schema literal with `meta.defaultOptions`, and the built plugins load without `effect` in their dependency graph. Rule findings are unchanged. Schema validation is stricter in two places: `null` is no longer accepted for an optional option, and optionless rules refuse non-object options instead of skipping validation.

## 10.0.2

### Patch Changes

- Refreshes dependency versions: Effect 4.2.2 and the `@effect` platform and OpenTelemetry packages 4.2. No published API changes.

- Resolve `@systemfsoftware/vitest-config` from its published package in `systemfsoftware/testing`. No API change.

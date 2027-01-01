# @systemfsoftware/oxlint-plugin-effect-platform

## 3.0.6

### Patch Changes

- Dependency ranges moved with the shared catalog: `@oxlint/plugins` `~1.99.0` in every plugin, and `oxlint` `~1.99.0` in `oxlint-plugin-dmmf-workflow` and `oxlint-plugin-effect-platform`. No published API changes.

- Dependency ranges moved with the shared catalog: `@oxc-project/types` `^0.164.0` in every plugin, and `oxc-parser` `^0.164.0` in `oxlint-plugin-test-discipline`. No published API changes.

## 3.0.5

### Patch Changes

- The plugins no longer depend on Effect at runtime: the `effect` peer dependency is gone, each rule declares a plain JSON Schema literal with `meta.defaultOptions`, and the built plugins load without `effect` in their dependency graph. Rule findings are unchanged. Schema validation is stricter in two places: `null` is no longer accepted for an optional option, and optionless rules refuse non-object options instead of skipping validation.

## 3.0.4

### Patch Changes

- Refreshes dependency versions: Effect 4.2.2 and the `@effect` platform and OpenTelemetry packages 4.2. No published API changes.

- The recommended config no longer registers the removed `packages/schema/effect-schema-law/src/recursion-laws.ts` path as a time-source port after the package moved to `systemfsoftware/effect-schema-law`.

- Resolve `@systemfsoftware/vitest-config` from its published package in `systemfsoftware/testing`. No API change.

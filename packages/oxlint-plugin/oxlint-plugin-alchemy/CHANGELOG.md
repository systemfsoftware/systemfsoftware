# @systemfsoftware/oxlint-plugin-alchemy

## 0.1.0-beta.2

### Patch Changes

- The plugins no longer depend on Effect at runtime: the `effect` peer dependency is gone, each rule declares a plain JSON Schema literal with `meta.defaultOptions`, and the built plugins load without `effect` in their dependency graph. Rule findings are unchanged. Schema validation is stricter in two places: `null` is no longer accepted for an optional option, and optionless rules refuse non-object options instead of skipping validation.

## 0.1.0-beta.1

### Minor Changes

- First release. Adds `run-file-default-stack` and `worker-entry-has-handler`. `run-file-default-stack` accepts a `stackPackage` option (empty by default) naming one module whose `Stack` named import is accepted alongside `Alchemy.Stack(...)`. `worker-entry-has-handler` requires a `folders` option, accepts an `allowedFiles` option, and reports a configuration error when `folders` is missing.

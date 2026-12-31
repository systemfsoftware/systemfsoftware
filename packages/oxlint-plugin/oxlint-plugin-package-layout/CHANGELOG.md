# @systemfsoftware/oxlint-plugin-package-layout

## 0.1.0-beta.2

### Patch Changes

- The plugins no longer depend on Effect at runtime: the `effect` peer dependency is gone, each rule declares a plain JSON Schema literal with `meta.defaultOptions`, and the built plugins load without `effect` in their dependency graph. Rule findings are unchanged. Schema validation is stricter in two places: `null` is no longer accepted for an optional option, and optionless rules refuse non-object options instead of skipping validation.

## 0.1.0-beta.1

### Minor Changes

- First release. Adds `no-cross-package-relative-path`, `src-stays-inside` and `scripts-export-nothing`, all at `error` in the plugin's recommended set. `src-stays-inside` accepts an `aliasPrefixes` option (empty by default) listing module specifier prefixes that resolve into `src/`.

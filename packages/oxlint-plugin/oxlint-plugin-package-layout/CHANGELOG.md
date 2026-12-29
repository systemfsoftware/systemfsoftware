# @systemfsoftware/oxlint-plugin-package-layout

## 0.1.0-beta.1

### Minor Changes

- First release. Adds `no-cross-package-relative-path`, `src-stays-inside` and `scripts-export-nothing`, all at `error` in the plugin's recommended set. `src-stays-inside` accepts an `aliasPrefixes` option (empty by default) listing module specifier prefixes that resolve into `src/`.

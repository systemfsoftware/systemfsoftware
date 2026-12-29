# @systemfsoftware/oxlint-plugin-alchemy

## 0.1.0-beta.1

### Minor Changes

- First release. Adds `run-file-default-stack` and `worker-entry-has-handler`. `run-file-default-stack` accepts a `stackPackage` option (empty by default) naming one module whose `Stack` named import is accepted alongside `Alchemy.Stack(...)`. `worker-entry-has-handler` requires a `folders` option, accepts an `allowedFiles` option, and reports a configuration error when `folders` is missing.

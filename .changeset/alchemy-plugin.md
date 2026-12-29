---
"@systemfsoftware/oxlint-plugin-alchemy": minor
---

First release. Adds `run-file-default-stack` and `worker-declared-by-alchemy`. `run-file-default-stack` accepts a `stackPackage` option (empty by default) naming one module whose `Stack` named import is accepted alongside `Alchemy.Stack(...)`, and reports a configuration error when `stackPackage` is not a string. `worker-declared-by-alchemy` requires a `folders` option, accepts an `allowedFiles` option, and reports a configuration error when `folders` is missing.

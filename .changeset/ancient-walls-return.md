---
"@systemfsoftware/oxlint-config-recommended": major
---

Enable `effecttsgo/new-schema-class`, `effecttsgo/deterministic-keys`, and `effecttsgo/async-function` at `error` in `libraryRules` and `entryRules`. Construct Effect Schema classes with `.make`, name Effect service and error keys by their module path, and replace `async` functions with Effect programs or explicit Promise chains; a repository that still uses a Schema class constructor, a non-deterministic key, or an async function now fails lint.

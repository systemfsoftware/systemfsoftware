---
"@systemfsoftware/oxlint-plugin-test-discipline": patch
---

When `oxc-parser` could not start, `workflow-property-subject` reported correct workflow properties as untraceable. Lint now stops once with the parser's original message and says to install the `@effect/tsgo` and `oxlint` versions that `@systemfsoftware/oxlint-config-recommended` lists as peer dependencies.

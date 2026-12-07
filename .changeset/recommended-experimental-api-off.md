---
"@systemfsoftware/oxlint-config-recommended": patch
---

The recommended config turns `effecttsgo/experimental-api-usage` off, like `effecttsgo/unstable-api-usage`, so using an Effect module marked `@stability experimental` (such as `effect/ai/AgUiSchema`) is no longer a lint error.

---
"@systemfsoftware/tsconfig": patch
---

The Effect presets no longer report `experimentalApiUsage`: a package may use an Effect module marked `@stability experimental`, such as `effect/ai/AgUiSchema`, without a diagnostic. `unstableApiUsage` and its allow list are unchanged.

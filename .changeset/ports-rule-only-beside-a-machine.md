---
"@systemfsoftware/oxlint-plugin-dmmf-workflow": patch
"@systemfsoftware/oxlint-config-dmmf": patch
"@systemfsoftware/oxlint-config-recommended": patch
---

`work-belongs-to-ports` now reports outside work and waiting only in files that use `Machine` from `@systemfsoftware/effect-machine`: promise wrappers, `fetch`, timers, waits, retries and timeouts pass in every other production file. `Effect.run*` is still refused in every production file, and test files, test folders and packages declaring a testing role stay exempt.

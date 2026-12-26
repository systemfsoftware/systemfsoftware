---
"@systemfsoftware/effect-machine": minor
---

The package now carries the module check. `moduleCheck()` from `@systemfsoftware/effect-machine/module-check/vite` stops a Vite, Vitest or tsdown run while a file has to divide or to join another, `module-check --project .` is the same check as a command, and `checkPackage` from `@systemfsoftware/effect-machine/module-check` is the same check as a function. To use any of them, add `oxc-parser` to your development dependencies. Nothing changes for a program that imports only `@systemfsoftware/effect-machine`.

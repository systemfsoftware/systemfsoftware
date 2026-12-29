---
"@systemfsoftware/oxlint-config-recommended": patch
"@systemfsoftware/oxlint-config-cell-architecture": patch
"@systemfsoftware/oxlint-config-dmmf": patch
"@systemfsoftware/tsconfig": patch
"@systemfsoftware/tsdown-config": patch
"@systemfsoftware/module-check": patch
---

Move the test suites of the packages into private test packages under `test/`. Published exports and source files are unchanged; the packed manifest no longer declares a `test` script or test-only development dependencies.

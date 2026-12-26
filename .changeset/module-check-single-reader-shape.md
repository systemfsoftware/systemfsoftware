---
"@systemfsoftware/module-check": minor
---

`module-check` now also runs as a Vite plugin, for Vite, Vitest and tsdown: `moduleCheck()` from `@systemfsoftware/module-check/vite` stops the build or the test run and lists each file with the change to make.

It also refuses a file that only declares types and schemas when one other file is all that reads it (`[single-reader-shape]`). Move the declarations into that file. A file that another package can reach, or that holds a function or a boundary, is left alone.

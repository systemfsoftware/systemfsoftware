---
"@systemfsoftware/oxlint-config-dmmf": minor
"@systemfsoftware/oxlint-config-recommended": minor
---

Both presets no longer limit how much a function branches. They set oxlint's `complexity` rule to 2 for every function under `src/` outside test files, pure decisions included, so a decision with two `if`s was refused. To keep a limit, set `complexity` in your own config. If you set none, a comment that switches `complexity` off no longer does anything and can be deleted.

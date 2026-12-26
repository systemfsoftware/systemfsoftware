---
"@systemfsoftware/oxlint-config-dmmf": minor
"@systemfsoftware/oxlint-config-recommended": minor
---

The preset no longer limits how much a function branches. It set oxlint's `complexity` rule to 2 for every function under `src/`, pure decisions included, so a decision with two `if`s was refused. To keep a limit, set `complexity` in your own config. A comment that switches `complexity` off for a line or a file no longer does anything and can be deleted.

---
"@systemfsoftware/module-check": minor
---

`module-check` now also refuses a file whose exports form two or more groups that share nothing (`[unrelated-exports]`). The finding lists each group and says to join them in one exported union when they are alternatives of one thing, and otherwise to give each group its own file. A file that only renames imports is told to re-export them instead.

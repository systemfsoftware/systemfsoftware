---
"@systemfsoftware/effect-machine": minor
---

`Lifecycle.make` takes `moves`, the state diagram: for each state, which command may move it where. A cell that makes another move does not compile, and neither does a declared move that its cell never makes. `Closed: {}` says that a closed thing stays closed.

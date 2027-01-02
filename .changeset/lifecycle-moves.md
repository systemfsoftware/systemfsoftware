---
"@systemfsoftware/effect-machine": minor
---

`Lifecycle.make` takes `moves`: for each state, the states that may follow it. A cell that enters any other state does not compile, and neither does a declared move that no cell makes. `Closed: []` says that a closed thing stays closed.

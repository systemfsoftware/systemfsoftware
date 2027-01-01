---
"@systemfsoftware/effect-machine": minor
---

Add `Lifecycle`: a thing with states, declared as a table with one cell for every state and every command. Each state is a tagged schema, and its rules are checks on that schema. A cell receives only its own state's data and answers with `State.enter(data, events)`, `Lifecycle.stay(...events)` or a declared error, so the next state and its events are decided together. These do not compile: a state with no cells, a command left undecided in one state, a cell that reads data its state does not hold, an undeclared error, a declared error or event no cell answers with, and a state value written by hand. A next state that breaks its schema is refused as `Lifecycle.IllegalState` and never returned. `make` throws when two states, commands, events or errors share a tag, or when the first state breaks its own schema.

---
"@systemfsoftware/effect-machine": minor
---

Add `Machine.record`: a thing with states that is saved between commands, with one answer for every state and every command. XState holds the states, refuses and moves; the types of `Machine` refuse what was forgotten. An answer gets its own state's data and ends with `State.enter(data, events)` inside `Machine.to(State)(…)`, with `Machine.stay(...events)`, or with an error that its command declares in `errors`. These do not compile: a command left unanswered in one state, a move to a state that the answer does not name, a named state that is never entered, an undeclared error or event, a declared one that never happens, and a state value written by hand. A next state that breaks its schema is refused as `Machine.IllegalState`.

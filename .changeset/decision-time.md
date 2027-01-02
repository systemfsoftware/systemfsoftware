---
'@systemfsoftware/effect-machine': minor
---

**A decision knows what time it is.** Every answer of a `Machine.record` gets `{ now }` as its third argument, so a daily limit or a deadline no longer depends on a day that the caller sends. `Store.handle` and `Store.deliver` take it from the clock. Calling `decide` yourself needs it too: `tank.decide(state, command, { now })`. `Check.run` also lets hours and days pass between commands.

Fixed: a key or an id that holds a zero character made the Postgres store unavailable for that command, and half a surrogate pair could make two keys one. Both are saved and read back exactly now. In memory and in a Durable Object, delivering a command whose id held half a surrogate pair never returned; that is fixed too. In tables that an earlier beta wrote, a key or an id with a backslash in it is no longer found.

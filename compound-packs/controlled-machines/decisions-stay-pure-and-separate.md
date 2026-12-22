---
title: One decide function chooses every next step, and ports only do the work and report facts
applies_when:
  - writing the decide function of a Machine.run
  - adding a Machine.read, Machine.write or Machine.timer port, or its layer
  - parsing a payload, reading a tag or judging an answer inside a port's layer
  - calling an external system that changes state from a machine
tags: [machine, workflow, schema, purity, idempotency]
---

Give each part of a machine to its owner:

- **Decide.** `decide(state, fact, now)` is the only place that chooses. It names every state and fact with `Match.exhaustive`, reads nothing but its arguments, and returns `Machine.next` or `Machine.done`. Use the `now` it is given, never a clock.
- **Read.** A `Machine.read` port asks something and changes nothing. Its layer uses only services declared with `Machine.ReadOnly`. Declare a service that way only when none of its methods can change anything.
- **Write.** A `Machine.write` port changes something. Send the key its layer is given to the external system, because an unfinished write runs again after a crash. A system that ignores the key may do the work twice.
- **Facts.** A port answers with a fact from its schema. A failure the program expects is a fact, so `decide` judges it. Decode a payload with a schema, and never branch on what it says.

```typescript
// WRONG: the port judges the answer, so decide never learns why
const live = Status.readLayer(({ payment }) =>
  Effect.map(gateway.status(payment), (status) => status.age > 60 ? Expired.make({}) : Pending.make({}))
)
// RIGHT: the port reports, and decide compares the age
const live = Status.readLayer(({ payment }) => Effect.map(gateway.status(payment), ({ age }) => Pending.make({ age })))
```

---
title: Each machine entry does one job, so reading, decoding, deciding and writing never share a callback
applies_when:
  - adding a Machine.read, Machine.mutate, Machine.notify, Machine.after or Machine.on entry
  - passing a Workflow.make decision to a machine
  - parsing a payload, reading a tag or choosing the next state inside a task callback
  - calling an external system that changes state from a machine
tags: [machine, workflow, schema, purity, idempotency]
---

Give each step of a machine to the entry that owns it:

- **Read.** `Machine.read`'s `run` returns the raw facts one decision needs. It never parses a payload, branches on its content, calls a decision or names a state. The one computation it may do is bound its own call: compute the time left before a deadline from Effect's `Clock`, skip the call when none is left, and return its own timeout as one of the facts, so the decision judges it.
- **Decode.** When the facts are not domain values yet, the entry's `decode` schema turns them into domain values. A decode failure reaches `onTaskError` beside the task's own errors; an entry that can fail in neither way takes no `onTaskError`.
- **Decide.** `decide` is a `Workflow.make` value. It alone chooses the next state. Its command is `{ context, value }` for `Machine.read`, `{ context, event }` for `Machine.on`, and the state's context itself for `Machine.after`. Any branch on domain data belongs here.
- **Write.** `Machine.mutate` performs a change, under an `IdempotencyKey` computed only from the state's context; send that key to the external system, because a restored actor runs the task again. `Machine.notify` performs an effect whose outcome never changes the state.

A callback that maps one outcome to one state (`onDone`, `onTaskError`, a timer's `to`) is a plain function with no branch. When a timer needs one, give `Machine.after` a `decide` in place of `to`. When the result of a write or an error needs one, move to a state that holds it and let a `Machine.read` in that state decide.

```typescript
// WRONG: one callback reads, parses, judges and picks the state
Machine.read({
  run: (context) => Effect.map(gateway.status(context.paymentId), (raw) => JSON.parse(raw).paid ? 'Paid' : 'Waiting'),
})
// RIGHT
Machine.read({
  run: (context) => Effect.flatMap(Gateway, (gateway) => gateway.status(context.paymentId)),
  decode: PaymentStatus,
  decide: judgePayment,
  onTaskError: (error) => Transition.to('Failed', { error }),
})
```

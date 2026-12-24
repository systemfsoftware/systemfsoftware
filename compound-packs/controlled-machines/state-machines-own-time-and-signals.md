---
title: A workflow becomes a state machine only when named states and time, competing events or waits are both part of its contract
applies_when:
  - choosing between a plain Effect and a state machine
  - adding polling, a timer, a deadline, an external event or a wait to a workflow
  - wrapping a sequence of Effects in a state machine
  - writing a recursive poll or a retry loop over a Ref and Effect.sleep
tags: [state-machine, xstate, effect, workflow, timers, signals]
---

Use `Machine.make` and `Machine.run` when both hold: the workflow has named states, and it has at least one of a delay or recurring timer, competing external events, or a wait for a signal from outside the program. Every `Machine.work` and `Machine.wait` state requires a deadline (`within`). Never hand-roll such a workflow from a `Ref`, `Effect.sleep` and recursion, or from a status field.

Keep everything else a plain Effect program:

- A one-shot or linear sequence of service calls (pack: effect-architecture, a-use-case-is-one-effect-around-pure-decisions.md).
- A call retried on a fixed policy, which is `Effect.retry` with a `Schedule`.
- Named states with none of the conditions above: a tagged union (pack: schema-modelling, states-are-tagged-unions.md) whose transitions are `Workflow.make` decisions.

Never add a machine, a state or an event only to organize sequential calls.

Nothing is saved between states; a process that dies loses the run. A signal sent while no state waits for it is dropped.

```typescript
// WRONG: states, a deadline and a wait hidden in a recursive loop
const poll = Effect.gen(function*() {
  if ((yield* Ref.get(status)) === 'paid') return
  yield* Effect.sleep('5 seconds')
  yield* poll
})
// RIGHT: the states declare bounded work and waits, and Machine.run supplies the layer
const payment = Machine.run(paymentMachine, { input: order, signals, layer: PaymentLive })
```

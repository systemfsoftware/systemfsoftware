---
title: A use case is one Effect program that gathers facts, calls a pure decision and carries out its outcome
applies_when:
  - writing or changing an operation that reads something, applies a business rule and then writes or answers
  - a business rule is mixed with service calls, clock reads or random values
  - deciding whether logic belongs in a Workflow.make decision or in the Effect program around it
  - a decision's outcome carries display text, colours or layout
tags: [effect, workflow, decision, purity, presentation]
---

Write a use case as one Effect program with three steps in order:

1. **Gather.** Read every fact the rule needs from services, the clock and random sources, decoded to domain values.
2. **Decide.** Pass them to a `Workflow.make` decision with `yield* Workflow.decide(workflow, command)`. The workflow's `.decide(command)` is a synchronous, pure function returning a `Result`; it calls no service, reads no clock or random source, and builds no layer. `Workflow.decide` records the outcome on the operation span and keeps the decision's typed error channel. Comparisons, exhaustive matching and helper functions are all fine inside the decision.
3. **Carry out.** Match the outcome exhaustively, one branch per variant, and perform that variant's effects.

A rule that chooses between domain outcomes belongs in the decision, never in the program around it. When the first outcome determines which facts to read next, gather and decide again in the same program. A program that makes no such choice needs no `Workflow.make`; never add one to a plain read or a plain write.

An outcome holds domain data (ids, counts, amounts), never text for a reader. A pure formatter turns it into text when it is carried out. A formatter may branch on how something looks, never on what happens.

```typescript
// WRONG: the rule reads a service halfway through and answers with display text
const reserve = (order: Order) =>
  Effect.gen(function*() {
    const onHand = yield* (yield* Stock).count(order.sku)
    if (onHand < order.quantity) return `Only ${onHand} left`
    yield* (yield* Stock).take(order)
  })
// RIGHT
const reserve = Effect.fn('reserve')(function*(order: Order) {
  const stock = yield* Stock
  const onHand = yield* stock.count(order.sku)
  const outcome = yield* Workflow.decide(reserveStock, { order, onHand })
  return yield* Match.value(outcome).pipe(Match.tagsExhaustive({
    Reserved: () => stock.take(order),
    Backordered: ({ short }) => stock.backorder(order, short),
  }))
})
```

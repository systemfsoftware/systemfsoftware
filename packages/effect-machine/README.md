# @systemfsoftware/effect-machine

Two tools for Effect programs:

- **`Workflow`** is a pure decision: decoded data in, one of a closed set of outcomes or a typed error out.
- **`Machine`** is for programs that wait. One pure function decides what happens next, every step is saved, and a program that dies carries on where it stopped.

A program that only reads, decides and writes needs no machine. Write it as a plain Effect that calls a `Workflow`.

Needs `effect` 4 and Node 24.11 or later.

## A machine

Charge an order once, and give up after a minute. This is [`examples/pay-order.ts`](https://github.com/systemfsoftware/systemfsoftware/blob/main/packages/effect-machine/examples/pay-order.ts).

```typescript
import { Machine } from '@systemfsoftware/effect-machine'
import { Match, Schema } from 'effect'

// What it can be doing, and how it can end.
const Charging = Schema.TaggedStruct('Charging', { order: Schema.String })
const Paid = Schema.TaggedStruct('Paid', { receipt: Schema.String })
const Unpaid = Schema.TaggedStruct('Unpaid', { reason: Schema.Literals(['declined', 'late']) })

// What it can do, and what each answers.
export const Charged = Schema.TaggedStruct('Charged', { receipt: Schema.String })
export const Declined = Schema.TaggedStruct('Declined', {})
export const Charge = Machine.write({
  tag: 'Charge',
  input: Schema.Struct({ order: Schema.String }),
  fact: Schema.Union([Charged, Declined]),
})
const Deadline = Machine.timer('Deadline')

export const payOrder = ({ order, startedAt }: { readonly order: string; readonly startedAt: number }) =>
  Machine.run({
    id: `pay/${order}`,
    version: 1,
    state: Charging,
    outcome: Schema.Union([Paid, Unpaid]),
    ports: [Charge, Deadline],
    start: Machine.next({
      state: Charging.make({ order }),
      commands: [Charge.make({ order }), Deadline.make({ at: startedAt + 60_000 })],
    }),
    decide: (_state, fact) =>
      Match.value(fact).pipe(
        Match.tag('Charged', ({ receipt }) => Machine.done(Paid.make({ receipt }))),
        Match.tag('Declined', () => Machine.done(Unpaid.make({ reason: 'declined' }))),
        Match.tag('Deadline', () => Machine.done(Unpaid.make({ reason: 'late' }))),
        Match.exhaustive,
      ),
  })
```

`decide` receives the current state, one fact and the time in milliseconds. It returns `Machine.next` to go on, or `Machine.done` to stop. Every answer, timer and event arrives there, so nothing else chooses what happens.

The commands you return are the work that should be running now:

- a new command starts;
- a command that is already running and is returned again keeps running;
- a command you leave out is stopped.

So a payment and its deadline race by being returned together, and the first to answer wins.

Give the port its implementation and run it:

```typescript
const ChargeLive = Charge.writeLayer(({ order }, key) =>
  Effect.flatMap(Payments, (payments) => payments.charge(order, { idempotencyKey: key }))
)

const program = Effect.flatMap(Clock.currentTimeMillis, (startedAt) => payOrder({ order: 'order-7', startedAt }))

NodeRuntime.runMain(program.pipe(Effect.provide([ChargeLive, PaymentsLive, StoreLive])))
```

A port or service you forget is a compile error.

## Ports

| Port                                  | For                                       | Its layer                                                                  |
| ------------------------------------- | ----------------------------------------- | -------------------------------------------------------------------------- |
| `Machine.read({ tag, input, fact })`  | asking something, which changes nothing   | `.readLayer((input) => …)`, which may use only `Machine.ReadOnly` services |
| `Machine.write({ tag, input, fact })` | changing something                        | `.writeLayer((input, key) => …)`                                           |
| `Machine.timer(tag)`                  | waiting until `at`, in epoch milliseconds | none                                                                       |

A port answers with a fact and does not judge it. A failure you expect is a fact too, such as `Declined`. An unexpected failure ends the machine as a defect.

Declare a service that only reads with `Machine.ReadOnly`:

```typescript
class Orders extends Machine.ReadOnly<Orders, {
  readonly total: (order: string) => Effect.Effect<Total>
}>()('shop/Orders') {}
```

Facts from outside, such as a cancellation, come in through `events`, a `Stream`. Events are not saved: one that arrives while the program is down is lost unless its source sends it again.

## Saving and resuming

Each step is saved before its commands start. Run the same `id` again after a crash and the machine continues from the last saved step:

- Work that had not answered starts again. A write gets the **same key** as before, so a system that honours idempotency keys does it once.
- A timer keeps its original `at`.
- A run that already finished returns its outcome and does no work.

You supply the `Store`. `save` must be conditional: it writes only when the stored revision equals `expected`, and otherwise fails with `RevisionConflict`. That is what stops two processes from running the same step.

```typescript
const StoreLive = Layer.effect(
  Store,
  Effect.map(SqlClient.SqlClient, (sql) => ({
    load: (id) => /* select id, revision, body … where id = ${id} */,
    save: ({ id, revision, body }, expected) => /* insert when expected is 0, else update … where revision = ${expected} */,
  })),
)
```

`memoryStore` keeps steps in memory, for tests and for programs that need no recovery.

Raise `version` when `state`, `outcome` or `ports` change shape. A step saved by another version fails with `CheckpointRefused`.

Interrupting the Effect, or closing its scope, stops the work and the timers. The last saved step stays, so the run can continue later.

## What stops you from going around it

The compiler refuses a missing case in `decide`, a command for a port you did not list, a hand-made key, a read that uses a service able to write, and a write performed outside a machine.

`@systemfsoftware/oxlint-plugin-dmmf-workflow` refuses the rest that code can show: outside work or waiting outside a layer, `Effect.run*`, a port that chooses between outcomes, a default case in `decide`, a decision that touches anything but its inputs, and a decision whose answer is thrown away.

Neither can see these, so they remain yours:

- a write that calls your own service directly from a plain Effect, which never meets the machine;
- a service declared `ReadOnly` that writes anyway;
- a business rule inside an ordinary service;
- a `Workflow` answer that is read and not obeyed. In a machine this cannot happen, because the answer is the next step.

## Decisions

`Workflow.make({ command, decision, error, decide })` returns a decision you call with `.decide(command)`. It is synchronous, does no I/O and returns a `Result`.

A decision's outcomes are tagged classes that share one family symbol:

```typescript
const Reservation: unique symbol = Symbol.for('shop/Reservation')

class Reserved
  extends Schema.TaggedClass<Reserved, { readonly brand: unique symbol }>()('Reserved', { quantity: Schema.Int })
{
  readonly [Reservation] = Reservation
}
class Backordered
  extends Schema.TaggedClass<Backordered, { readonly brand: unique symbol }>()('Backordered', { short: Schema.Int })
{
  readonly [Reservation] = Reservation
}

const reserveStock = Workflow.make({
  command: Schema.Struct({ requested: Schema.Int, onHand: Schema.Int }),
  decision: Schema.Union([Reserved, Backordered]),
  error: Schema.Never,
  decide: ({ requested, onHand }) =>
    Match.value(requested <= onHand).pipe(
      Match.when(true, () => Result.succeed(Reserved.make({ quantity: requested }))),
      Match.when(false, () => Result.succeed(Backordered.make({ short: requested - onHand }))),
      Match.exhaustive,
    ),
})
```

`decision` can also be a `Schema.Array` of tagged events. The compiler refuses a decision that breaks these rules, and the error names the fix:

| You wrote                                                        | The error names         |
| ---------------------------------------------------------------- | ----------------------- |
| a `decision` of `Schema.Boolean`, or an outcome without a `_tag` | `UntaggedDecision`      |
| one outcome and `error: Schema.Never`                            | `SingleVariantDecision` |
| outcome classes without a shared family symbol                   | `UnsharedTypeId`        |
| an outcome that is a `Schema.TaggedError`                        | `ErrorClassDecision`    |
| an error without a `_tag`                                        | `UntaggedError`         |
| a `decision` of `Schema.Never`                                   | `UninhabitedDecision`   |

## Coming from effect-cell-types

This package replaces `@systemfsoftware/effect-cell-types`, which gets no further releases.

- Import `Workflow` from here and call `workflow.decide(command)` instead of `workflow(command)`.
- Delete `static [Workflow.InstrumentationBrand]` from command classes. A command can be any schema.
- Replace `Cell`, `Sandwich`, `Blueprint` and `Handle` with plain Effect programs and services.

# @systemfsoftware/effect-machine

Two tools for Effect programs:

- **`Workflow`** is a pure decision: decoded data in, one of a closed set of outcomes or a typed error out.
- **`Machine`** is for programs that wait on outside work, a signal or a deadline. A state decides what happens next, and the outside work runs through services that are available only inside a machine.

A program that only reads, decides and writes needs no machine. Write it as a plain Effect that calls a `Workflow`.

Needs `effect` 4 and Node 24.11 or later.

## A machine

Charge an order once, and give up after a minute. This is [`examples/pay-order.ts`](https://github.com/systemfsoftware/systemfsoftware/blob/main/packages/effect-machine/examples/pay-order.ts).

```typescript
import { Machine, Workflow } from '@systemfsoftware/effect-machine'
import { Duration, Effect, Result, Schema, Stream } from 'effect'

const Charging = Schema.TaggedStruct('Charging', { order: Schema.String })
const Paid = Schema.TaggedStruct('Paid', { receipt: Schema.String })
const Unpaid = Schema.TaggedStruct('Unpaid', { reason: Schema.Literals(['declined', 'late', 'unreadable']) })

const Charged = Schema.TaggedStruct('Charged', { receipt: Schema.String })
const Declined = Schema.TaggedStruct('Declined', {})
const ChargeAnswer = Schema.Union([Charged, Declined])

const ChargeDecisionTypeId: unique symbol = Symbol.for('@systemfsoftware/effect-machine/example/ChargeDecision')
type ChargeDecisionTypeId = typeof ChargeDecisionTypeId

class ChargeAccepted extends Schema.TaggedClass<ChargeAccepted, { readonly brand: unique symbol }>()('ChargeAccepted', {
  receipt: Schema.String,
}) {
  readonly [ChargeDecisionTypeId] = ChargeDecisionTypeId
}

class ChargeRefused
  extends Schema.TaggedClass<ChargeRefused, { readonly brand: unique symbol }>()('ChargeRefused', {})
{
  readonly [ChargeDecisionTypeId] = ChargeDecisionTypeId
}

const chargeDecision = Workflow.make({
  command: ChargeAnswer,
  decision: Schema.Union([ChargeAccepted, ChargeRefused]),
  error: Schema.Never,
  decide: (answer: typeof ChargeAnswer.Type) =>
    Result.succeed(
      answer._tag === 'Charged'
        ? ChargeAccepted.make({ receipt: answer.receipt })
        : ChargeRefused.make({}),
    ),
})

class Payments extends Machine.Service<Payments, {
  readonly charge: (order: string) => Effect.Effect<typeof ChargeAnswer.Type, never>
}>()('shop/Payments') {}

const ChargingLive = Payments.layer({
  charge: (order) => Effect.succeed(Charged.make({ receipt: `receipt-${order}` })),
})

const payOrderMachine = Machine.make({
  outcomes: [Paid, Unpaid],
  start: ({ order }: { readonly order: string }) => Charging.make({ order }),
  states: {
    Charging: Machine.work(Charging, {
      run: ({ order }) => Payments.calls.charge(order),
      answer: ChargeAnswer,
      within: () => Duration.seconds(60),
      decide: {
        workflow: chargeDecision,
        command: (_state, answer) => answer,
      },
      on: {
        ChargeAccepted: (_state, decision) => Paid.make({ receipt: decision.receipt }),
        ChargeRefused: () => Unpaid.make({ reason: 'declined' }),
        Undecodable: () => Unpaid.make({ reason: 'unreadable' }),
        TimedOut: () => Unpaid.make({ reason: 'late' }),
      },
    }),
  },
})

export const payOrder = (order: string) =>
  Machine.run(payOrderMachine, {
    input: { order },
    signals: Stream.empty,
    layer: ChargingLive,
  })
```

A service method is an opaque call that only the library executes. Declare the service with `Machine.Service`, call `Self.calls.method(args)` in `run`, give the implementation through `.layer(live)`, and pass that layer to `Machine.run`. The layer holds a sealed value with no callable members, so a service value taken from the layer cannot be called by outside code. Live implementations can be object literals whose methods use `this`, or class instances with prototype methods.

### `Machine.work`

`Machine.work(StateSchema, { run, answer, within, decide, on })` declares a state that does outside work:

- `run(state)` returns one `Machine.Service` call, such as `Payments.calls.charge(order)`. It is a `Call`, not an Effect: it cannot be yielded, piped, provided or run outside a machine. A run whose branches call two different services is refused: one state calls one service; to choose between two, use two states.
- `answer` is the schema the library decodes the call's answer with. If it does not decode, the state sees an `Undecodable` fact with the decode message instead of an answer.
- `within(state)` is the state's required deadline, as a `Duration.Input`. It must be finite; a non-finite deadline fails the run with a message naming the state. Zero or a negative duration means already expired.
- `decide` is required. Its `workflow` is a `Workflow` made by this package, and its `command(state, answer)` maps the decoded answer to that workflow's command. The machine runs the workflow decision itself.
- `on` is a record with one handler per case. Each handler receives the current state and the decision or fact, and returns the next state or outcome. The cases are every decision tag, every decision error tag, every failure tag from `run`, `Undecodable`, and `TimedOut`. The answer's own tags are not handler keys.

A handler that returns something other than a declared state or outcome is refused by the compiler.

### `Machine.wait`

`Machine.wait(StateSchema, { signals, within, on })` declares a state that waits for one of `signals` or its deadline:

- `signals` is the array of tagged signal schemas the state accepts.
- `within(state)` is the required deadline. It must be finite; a non-finite deadline fails the run with a message naming the state. Zero or a negative duration means already expired.
- `on` has one handler for every signal tag and one for `TimedOut`. The `TimedOut` fact carries `at`, the epoch millisecond when the deadline passed.

The `signals` stream passed to `Machine.run` feeds the waiting states. A signal sent while no state is waiting for it is dropped. If two signals are sent together, the first is handled and the second is dropped, because the machine has already left the waiting state. No buffer is kept.

### `Machine.make` and `Machine.run`

`Machine.make({ outcomes, start, states })` builds a complete machine:

- `outcomes` lists every outcome schema;
- `start(input)` returns the first state, or an outcome, which ends the run at once;
- `states` maps each state's tag to its `Machine.work` or `Machine.wait` declaration.

A state may transition to itself; it exits and enters again, so its work runs again with the new state value and its deadline restarts. The compiler requires every transition target to be a declared state or outcome, every state key to match its schema's tag, and every handler case to be present. `Machine.run` accepts only the result of `Machine.make`.

```typescript
Machine.run(machine, {
  input,
  signals,
  layer,
})
```

`Machine.run` returns an `Effect.Effect<Outcome, never, never>`: the layer supplies every service the machine needs, and the signal stream must require none, so no requirement or error is left. The layer is checked in the type: it must name its services, and a missing service is reported in the compiler error.

## What neither the compiler nor lint refuses

- whether a service method's implementation behaves as its type promises;
- whether a deadline is long enough for the work it bounds;
- whether a handler picks the right next state for a fact, only that it picks one;
- whether side effects in `start`, `within` or a handler are harmless when the program repeats them;
- whether a signal source sends the expected signal, or sends it at the right time;
- `@ts-expect-error` and lint-disable comments can silence the compiler or the linter;
- `Reflect.get(globalThis, 'fetch')` reaches the global fetch without naming it directly;
- an HTTP client whose name is not `fetch` is not refused;
- a command function can leave out part of the answer it receives;
- an implementation inside a layer can still start a detached fork that outlives the state's deadline;
- two services declared with the same id and the same method shape cannot be told apart by type, so a layer for one satisfies the other and runs its implementation;
- the implementation given to `X.layer` is ordinary code, so a program that keeps it in a variable can call it directly;
- work that cannot be interrupted keeps `Machine.run` open after its deadline, and its late answer is dropped.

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

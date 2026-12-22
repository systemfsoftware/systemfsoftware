# @systemfsoftware/effect-machine

Two tools for Effect programs:

- **`Workflow`** is a pure decision: decoded data in, one of a closed set of outcomes or a typed error out.
- **`Machine`** is for programs that wait: named states that hold a timer, a running task, competing events or a saved position. Its states move by `Workflow` decisions.

A program that only reads, decides and writes needs no machine. Write it as a plain Effect that calls a `Workflow`.

Needs `effect` 4 and Node 24.11 or later.

## A machine

Check for a report every five seconds, and give up after a set number of checks.

```typescript
import { Machine, Transition, Workflow } from '@systemfsoftware/effect-machine'
import { Clock, Effect, Match, Result, Schema } from 'effect'

const States = {
  Checking: Schema.Struct({ checksLeft: Schema.Finite }),
  Waiting: Schema.Struct({ checksLeft: Schema.Finite, nextCheckAt: Schema.Finite }),
  Ready: Schema.Struct({ url: Schema.String }),
  GaveUp: Schema.Struct({ reason: Schema.String }),
}

const Report = Schema.Struct({ url: Schema.NullOr(Schema.String), checkedAt: Schema.Finite })

const judgeReport = Workflow.make({
  command: Schema.Struct({ context: States.Checking, value: Report }),
  decision: Transition.directiveSchema(States),
  error: Schema.Never,
  decide: ({ context, value }) => {
    if (value.url !== null) return Result.succeed(Transition.to('Ready', { url: value.url }))
    return Match.value(context.checksLeft > 1).pipe(
      Match.when(true, () =>
        Result.succeed(
          Transition.to('Waiting', { checksLeft: context.checksLeft - 1, nextCheckAt: value.checkedAt + 5_000 }),
        )),
      Match.when(false, () => Result.succeed(Transition.to('GaveUp', { reason: 'no checks left' }))),
      Match.exhaustive,
    )
  },
})

export const awaitReport = <E, R>(findReport: Effect.Effect<string | null, E, R>) =>
  Machine.finalize(
    Machine.wire(
      Machine.define({
        id: 'await-report',
        version: 1,
        input: Schema.Struct({ checks: Schema.Finite }),
        states: States,
        initial: 'Checking',
        final: ['Ready', 'GaveUp'],
        events: {},
        context: (input) => ({ checksLeft: input.checks }),
        onRejected: () => Effect.void,
      }),
      {
        Checking: () =>
          Machine.read({
            run: () => Effect.all({ url: findReport, checkedAt: Clock.currentTimeMillis }),
            decode: Report,
            decide: judgeReport,
            onTaskError: () => Transition.to('GaveUp', { reason: 'the report store failed' }),
          }),
        Waiting: () =>
          Machine.after({
            name: 'next-check',
            at: (context) => context.nextCheckAt,
            to: (context) => Transition.to('Checking', { checksLeft: context.checksLeft }),
          }),
      },
    ),
    {
      Ready: (context) => Result.succeed(context.url),
      GaveUp: (context) => Result.fail(context.reason),
    },
  )
```

Run it to its final state inside a Scope:

```typescript
const url = Effect.scoped(Machine.runUntilFinal(awaitReport(findReport), { checks: 10 }))
```

`url` succeeds with the `Ready` value or fails with the `GaveUp` reason. Services that `findReport` needs stay in the Effect's requirements until you provide them.

## Building a machine

1. `Machine.define` names the states, their schemas, the initial and final states, the events and the starting context.
2. `Machine.wire` says what each active state does: `Machine.read` runs a task and passes its result to a pure decision, `Machine.after` sets a timer, `Machine.on` handles an event. `Machine.entries` combines them.
3. `Machine.finalize` turns each final state into a success or a failure. Only a finalized machine runs.

## Decisions

`Workflow.make({ command, decision, error, decide })` returns a decision you call with `.decide(command)`. It is synchronous, does no I/O and returns a `Result`.

In a machine, `Transition.directiveSchema(States)` is the `decision` and `Transition.to` builds the outcome, as above. On its own, a decision's outcomes are tagged classes that share one family symbol:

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

## Running a machine

- `Machine.runUntilFinal` starts a machine and waits for its result.
- `Machine.spawn` returns a running actor you can send events to, inspect and snapshot.
- `Machine.runMain` runs a machine as a program's entry point and takes a layer that supplies every service it needs.

Closing the Scope stops the actor, its tasks and its timers.

A snapshot records the state, its context and its pending timers. Restoring one checks the machine's id and version first and fails if they differ.

# @systemfsoftware/effect-machine

State machines for Effect programs that wait: named states that hold a timer, a running task, competing events or a saved position. A program that only reads, decides and writes does not need one; write it as a plain Effect.

Needs `effect` 4 and Node 24.11 or later.

## Example

Check for a report every five seconds, and give up after a set number of checks.

```typescript
import { Workflow } from '@systemfsoftware/effect-cell-types'
import { Machine, Transition } from '@systemfsoftware/effect-machine'
import { Clock, Effect, Result, Schema } from 'effect'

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
    if (context.checksLeft <= 1) return Result.succeed(Transition.to('GaveUp', { reason: 'no checks left' }))
    return Result.succeed(
      Transition.to('Waiting', { checksLeft: context.checksLeft - 1, nextCheckAt: value.checkedAt + 5_000 }),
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

Decisions are `Workflow.make` values from `@systemfsoftware/effect-cell-types`: they take decoded data and return the next state, with no I/O.

## Running a machine

- `Machine.runUntilFinal` starts a machine and waits for its result.
- `Machine.spawn` returns a running actor you can send events to, inspect and snapshot.
- `Machine.runMain` runs a machine as a program's entry point and takes a layer that supplies every service it needs.

Closing the Scope stops the actor, its tasks and its timers.

A snapshot records the state, its context and its pending timers. Restoring one checks the machine's id and version first and fails if they differ.

import { Workflow } from '@systemfsoftware/effect-cell-types'
import { describe, it } from '@systemfsoftware/vitest'
import { Effect, Result, Schema } from 'effect'
import { TestClock } from 'effect/testing'
import { Machine, Transition } from '../src/mod.js'

const IdleContext = Schema.Struct({ count: Schema.Number })
const DoneContext = Schema.Struct({ count: Schema.Number })
const States = { Idle: IdleContext, Done: DoneContext }
const Events = { Inc: Schema.Struct({ type: Schema.Literal('Inc') }) }
const DecisionSchema = Transition.directiveSchema(States)
const CommandSchema = Schema.Struct({ context: IdleContext, event: Events.Inc })

const increment = Workflow.make({
  command: CommandSchema,
  decision: DecisionSchema,
  error: Schema.Never,
  decide: ({ context }) => Result.succeed(Transition.to('Idle', { count: context.count + 1 })),
})

const LoadingContext = Schema.Struct({})
const ReadyContext = Schema.Struct({ value: Schema.Number })
const ReadStates = { Loading: LoadingContext, Ready: ReadyContext, Failed: Schema.Struct({ message: Schema.String }) }
const readWorkflow = Workflow.make({
  command: Schema.Struct({ context: LoadingContext, value: Schema.Number }),
  decision: Transition.directiveSchema(ReadStates),
  error: Schema.Never,
  decide: ({ value }) => Result.succeed(Transition.to('Ready', { value: value + 1 })),
})
const readMachine = Machine.finalize(
  Machine.wire(
    Machine.define({
      id: 'reader',
      version: 1,
      input: Schema.Struct({}),
      states: ReadStates,
      initial: 'Loading',
      final: ['Ready', 'Failed'],
      events: {},
      context: () => ({}),
      onRejected: () => Effect.void,
    }),
    {
      Loading: () =>
        Machine.read({
          run: () => Effect.succeed(41),
          decode: Schema.Number,
          decide: readWorkflow,
          onTaskError: () => Transition.to('Failed', { message: 'failed' }),
        }),
    },
  ),
  {
    Ready: (context) => Result.succeed(context.value),
    Failed: (context) => Result.fail(context.message),
  },
)

const TimerStates = { Waiting: Schema.Struct({ at: Schema.Number }), Done: Schema.Struct({}) }
const timerMachine = Machine.finalize(
  Machine.wire(
    Machine.define({
      id: 'timer',
      version: 1,
      input: Schema.Struct({ at: Schema.Number }),
      states: TimerStates,
      initial: 'Waiting',
      final: ['Done'],
      events: {},
      context: (input) => ({ at: input.at }),
      onRejected: () => Effect.void,
    }),
    {
      Waiting: () =>
        Machine.after({
          name: 'deadline',
          at: (context) => context.at,
          to: () => Transition.to('Done', {}),
        }),
    },
  ),
  {
    Done: () => Result.succeed('timed-out'),
  },
)

const machine = Machine.finalize(
  Machine.wire(
    Machine.define({
      id: 'counter',
      version: 1,
      input: Schema.Struct({ count: Schema.Number }),
      states: States,
      initial: 'Idle',
      final: ['Done'],
      events: Events,
      context: (input) => ({ count: input.count }),
      onRejected: () => Effect.void,
    }),
    {
      Idle: () => Machine.on('Inc', { event: Events.Inc, decide: increment }),
    },
  ),
  {
    Done: (context) => Result.succeed(context.count),
  },
)

describe('controlled machine', () => {
  it('Should_EnterTheTerminalState_When_TheAfterTimerElapses', function*({ expect }) {
    const result = yield* Effect.scoped(
      Effect.gen(function*() {
        const actor = yield* Machine.spawn(timerMachine, { at: 1000 })
        yield* TestClock.adjust('2 seconds')
        return yield* actor.awaitFinal()
      }),
    )
    yield* expect(result).toBe('timed-out')
  })

  it('Should_FinishWithTheReadDecisionResult_When_TheInvokedReadCompletes', function*({ expect }) {
    const result = yield* Effect.scoped(Machine.runUntilFinal(readMachine, {}))
    yield* expect(result).toBe(42)
  })

  it('Should_ApplyASelfTransition_When_AnEventIsHandled', function*({ expect }) {
    const result = yield* Effect.scoped(
      Effect.gen(function*() {
        const actor = yield* Machine.spawn(machine, { count: 1 })
        return yield* actor.send({ type: 'Inc' }).pipe(Effect.timeout('1 second'))
      }),
    )
    yield* expect({
      tag: result._tag,
      context: result._tag === 'Applied' ? result.context : undefined,
    }).toEqual({ tag: 'Applied', context: { count: 2 } })
  })
})

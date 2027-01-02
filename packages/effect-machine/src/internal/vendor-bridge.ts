import { createEffectActor, createEffectLogic, join, send, setupEffect } from '@xstate/effect'
import { Cause, Clock, Context, Duration, Effect, Exit, Fiber, Layer, Schema, Stream } from 'effect'
import { isSuccess } from 'effect/Result'
import * as Result from 'effect/Result'
import { setup, transition } from 'xstate'
import * as Failure from '../Failure.js'
import type { Moment } from '../Keeping.js'
import type { Call } from '../Machine.js'
import { decideWithTrace } from './decision-trace.js'
import type { TracedWorkflow } from './decision-trace.js'
import { MachineDefect } from './MachineDefect.js'

type TagRecord<Tag extends string> = Readonly<Record<'_tag', Tag>>
type Tagged = TagRecord<string>
type TaggedSchema = Schema.Codec<Tagged, Tagged, never, never>
type Widened<A = unknown> = A

type WorkflowRuntime = TracedWorkflow<Tagged, Tagged, Tagged>

interface Choice {
  readonly workflow: WorkflowRuntime
  readonly command: (state: Tagged, answer: Tagged) => Tagged
}

interface StateSpec {
  readonly work?: {
    readonly run: (state: Tagged) => object
    readonly answer: Schema.Schema<Tagged>
    readonly choice: Choice
  }
  readonly within: (state: Tagged) => Duration.Input
  readonly signals: ReadonlyArray<string>
  readonly decide: (state: Tagged, fact: Tagged) => Tagged
}

interface BuiltMachine {
  readonly outcomes: ReadonlyArray<string>
  readonly start: (input: never) => Tagged
  readonly states: Readonly<Record<string, StateSpec>>
}

const stateSpecs = new WeakMap<object, StateSpec>()
const machines = new WeakMap<object, BuiltMachine>()

type SchemaField = { readonly schema: { readonly literal?: string } }
type TaggedFields = Readonly<Record<string, SchemaField>>

const tagOf = (schema: Schema.Schema<Tagged>): string => {
  const fields = (schema as never as { readonly fields?: TaggedFields }).fields
  const literal = fields?.['_tag']?.schema.literal
  if (typeof literal !== 'string') {
    throw new TypeError('a machine state, outcome or signal schema must be a tagged struct')
  }
  return literal
}

const decider = (on: object): StateSpec['decide'] => {
  const handlers = on as never as Readonly<Record<string, (state: Tagged, fact: Tagged) => Tagged>>
  return (state, fact) => {
    const tag = fact['_tag']
    const handler = handlers[tag]
    if (handler === undefined) throw new TypeError(`no handler answers the fact "${tag}"`)
    return handler(state, fact)
  }
}

const opaqueState = (spec: StateSpec): never => {
  const made = {}
  stateSpecs.set(made, spec)
  return made as never
}

const workState = <
  S extends Tagged,
  Answer extends TaggedSchema,
  const On extends object,
  Command,
>(
  spec: {
    readonly run: (state: S) => object
    readonly answer: Answer
    readonly within: (state: S) => Duration.Input
    readonly decide: {
      readonly workflow: object
      readonly command: (state: S, answer: Answer['Type']) => Command
    }
    readonly on: On
  },
): never =>
  opaqueState({
    work: {
      run: spec.run as never as (state: Tagged) => object,
      answer: spec.answer as never as Schema.Schema<Tagged>,
      choice: {
        workflow: spec.decide.workflow as never as WorkflowRuntime,
        command: spec.decide.command as never as Choice['command'],
      },
    },
    within: spec.within as never as (state: Tagged) => Duration.Input,
    signals: [],
    decide: decider(spec.on),
  })

const waitState = <
  S extends Tagged,
  const Signals extends ReadonlyArray<TaggedSchema>,
  const On extends object,
>(
  spec: {
    readonly signals: Signals
    readonly within: (state: S) => Duration.Input
    readonly on: On
  },
): never =>
  opaqueState({
    signals: (spec.signals as never as ReadonlyArray<Schema.Schema<Tagged>>).map(tagOf),
    within: spec.within as never as (state: Tagged) => Duration.Input,
    decide: decider(spec.on),
  })

const makeMachine = <Input, const States extends object>(
  spec: {
    readonly outcomes: ReadonlyArray<Schema.Schema<Tagged>>
    readonly start: (input: Input) => Tagged
    readonly states: States
  },
): never => {
  const outcomes = spec.outcomes.map(tagOf)
  const states: Record<string, StateSpec> = {}
  for (const [name, value] of Object.entries(spec.states as never as Readonly<Record<string, object>>)) {
    const found = stateSpecs.get(value)
    if (found === undefined) throw new TypeError(`the state "${name}" was not made by Machine.work or Machine.wait`)
    states[name] = found
  }
  const made = {}
  machines.set(made, {
    outcomes,
    start: spec.start as never as (input: never) => Tagged,
    states,
  })
  return made as never
}

interface ServiceCallMeta {
  readonly service: object
  readonly method: string
  readonly args: ReadonlyArray<Widened>
}

const callMeta = new WeakMap<object, ServiceCallMeta>()
const serviceImplementations = new WeakMap<object, object>()

type CallNamespace<Self, Shape> = {
  readonly [K in keyof Shape]: Shape[K] extends (...args: infer Args) => Effect.Effect<infer A, infer E>
    ? (...args: Args) => Call<A, E, Self>
    : never
}

const callNamespace = <Self, Shape>(service: object): CallNamespace<Self, Shape> =>
  new Proxy(Object.create(null), {
    get: (_target, property) => {
      if (typeof property !== 'string') return undefined
      return (...args: ReadonlyArray<Widened>) => {
        const call = Object.create(null) as object
        callMeta.set(call, { service, method: property, args })
        return call
      }
    },
  }) as never

const serviceLayer = (tag: object, live: object): never => {
  const sealed = Object.create(null) as object
  serviceImplementations.set(sealed, live)
  return Layer.succeed(tag as never, sealed as never) as never
}

const executeCall = (call: Widened): Effect.Effect<Tagged, Tagged, never> => {
  const meta = typeof call === 'object' && call !== null ? callMeta.get(call) : undefined
  if (meta === undefined) {
    return Failure.die(MachineDefect.make({ message: 'a machine work state must run one Machine.Service call' }))
  }
  return Effect.contextWith((context) => {
    const sealed = Context.get(context as never, meta.service as never) as never as object
    const live = serviceImplementations.get(sealed)
    if (live === undefined) {
      return Failure.die(
        MachineDefect.make({
          message:
            `the service value for method "${meta.method}" was not created by Machine.Service.layer; pass X.layer(live) to Machine.run`,
        }),
      )
    }
    const method = Reflect.get(live, meta.method) as never
    if (typeof method !== 'function') {
      return Failure.die(MachineDefect.make({ message: `the service call method "${meta.method}" is missing` }))
    }
    return Effect.suspend(() =>
      (method as never as (...args: ReadonlyArray<Widened>) => Effect.Effect<Tagged, Tagged, never>).apply(
        live,
        meta.args as never,
      )
    )
  })
}

const StartedEvent = '@effect-machine/internal/work-started'
const TimeoutEvent = '@effect-machine/internal/work-deadline'

type ParentActor = { readonly send?: (event: { readonly type: string }) => void }
type ActorSelf = { readonly _parent?: ParentActor }

const notifyWorkStarted = (self: ActorSelf): Effect.Effect<void> =>
  Effect.gen(function*() {
    const parent = self._parent
    if (parent?.send === undefined) {
      return yield* Failure.die(MachineDefect.make({ message: 'a machine work state has no parent actor' }))
    }
    parent.send({ type: StartedEvent })
  })

const runWork = (state: StateSpec, stateValue: Tagged, self: ActorSelf): Effect.Effect<Tagged, never, never> => {
  const work = state.work
  if (work === undefined) {
    return Failure.die(MachineDefect.make({ message: 'a wait state has no work to run' }))
  }
  const answer = Schema.decodeUnknownEffect(work.answer) as never as (
    value: Tagged,
  ) => Effect.Effect<Tagged, { readonly message: string }, never>
  const made = (decoded: Tagged): Effect.Effect<Tagged, never, never> =>
    Effect.map(
      decideWithTrace(work.choice.workflow, work.choice.command(stateValue, decoded)),
      (result) => isSuccess(result) ? result.success : result.failure,
    )
  const program = Effect.suspend(() => executeCall(work.run(stateValue))).pipe(
    Effect.matchEffect({
      onFailure: (failure) => Effect.succeed(failure),
      onSuccess: (value) =>
        answer(value).pipe(
          Effect.matchEffect({
            onFailure: (error) => Effect.succeed({ _tag: 'Undecodable', message: error.message } as never as Tagged),
            onSuccess: made,
          }),
        ),
    }),
  )
  return Effect.gen(function*() {
    const running = yield* Effect.forkScoped(program)
    yield* Effect.yieldNow
    yield* notifyWorkStarted(self)
    return yield* Fiber.join(running)
  }) as never as Effect.Effect<Tagged, never, never>
}

type Ctx = { readonly now: Tagged }
type DoneEvent = { readonly output: Tagged }
type SignalEvent = { readonly signal: Tagged }
type MachineConfig = {
  readonly context: Ctx
  readonly initial: string
  readonly output?: (args: { readonly context: Ctx }) => Tagged
  readonly states: Readonly<Record<string, object>>
}
type Setup = { readonly createMachine: (config: MachineConfig) => object }
type CancelEnqueue = { readonly cancel: (key: string) => void }
type RaiseEnqueue = {
  readonly raise: (
    event: { readonly type: string },
    options: { readonly id: string; readonly delay: number },
  ) => void
}

const recordOf = (entries: ReadonlyArray<readonly [string, object]>): Readonly<Record<string, object>> =>
  Object.fromEntries(entries) as Readonly<Record<string, object>>

const deadlineMillis = (name: string, within: (state: Tagged) => Duration.Input, state: Tagged): number => {
  const millis = Duration.toMillis(within(state))
  if (!Number.isFinite(millis)) {
    throw new TypeError(`the state "${name}" has a deadline that is not finite: ${String(millis)}`)
  }
  return millis
}

const runMachine = <Input, Signal extends Tagged>(
  machine: object,
  options: {
    readonly input: Input
    readonly signals: Stream.Stream<Signal, never, never>
    readonly layer: object
  },
): Effect.Effect<never, never, never> => {
  const built = machines.get(machine)
  if (built === undefined) {
    return Failure.die(MachineDefect.make({ message: 'Machine.run requires a machine made by Machine.make' }))
  }
  const { input, signals, layer } = options
  return Effect.flatMap(Clock.Clock, (clock) => {
    const go = (next: Tagged) => ({ target: next['_tag'], context: { now: next }, reenter: true })
    const first = built.start(input as never)
    const chart = (setupEffect({
      delays: {
        within: ({ context }: { readonly context: Ctx }) => {
          const state = built.states[context.now['_tag']]
          if (state === undefined) throw new TypeError('a machine reached a state that was not declared')
          return deadlineMillis(context.now['_tag'], state.within, context.now)
        },
      },
    } as never) as never as Setup).createMachine({
      context: { now: first },
      initial: first['_tag'],
      output: ({ context }: { readonly context: Ctx }) => context.now,
      states: {
        ...recordOf(built.outcomes.map((name) => [name, { type: 'final' }] as const)),
        ...recordOf(
          Object.entries(built.states).map(([name, state]) => {
            const deadline = `@effect-machine/internal/deadline:${name}`
            const signalOn = Object.fromEntries(
              state.signals.map((tag) => [
                tag,
                ({ context, event }: { readonly context: Ctx; readonly event: SignalEvent }) =>
                  go(state.decide(context.now, event.signal)),
              ]),
            )
            const timedOut = (context: Ctx) =>
              go(
                state.decide(context.now, {
                  _tag: 'TimedOut',
                  at: clock.currentTimeMillisUnsafe(),
                } as never as Tagged),
              )
            if (state.work === undefined) {
              return [
                name,
                {
                  after: {
                    within: ({ context }: { readonly context: Ctx }) => timedOut(context),
                  },
                  on: signalOn,
                },
              ] as const
            }
            return [
              name,
              {
                invoke: {
                  src: createEffectLogic(({ input, self }) =>
                    runWork(state, input as never as Tagged, self as never as ActorSelf)
                  ),
                  input: ({ context }: { readonly context: Ctx }) => context.now,
                  onDone: ({ context, event }: { readonly context: Ctx; readonly event: DoneEvent }) =>
                    go(state.decide(context.now, event.output)),
                },
                exit: (_args: object, enq: CancelEnqueue) => {
                  enq.cancel(deadline)
                },
                on: {
                  ...signalOn,
                  [StartedEvent]: (
                    { context }: { readonly context: Ctx },
                    enq: RaiseEnqueue,
                  ) => {
                    const current = built.states[context.now['_tag']]
                    if (current === undefined) throw new TypeError('a machine reached a state that was not declared')
                    enq.raise({ type: TimeoutEvent }, {
                      id: deadline,
                      delay: deadlineMillis(context.now['_tag'], current.within, context.now),
                    })
                  },
                  [TimeoutEvent]: ({ context }: { readonly context: Ctx }) => timedOut(context),
                },
              },
            ] as const
          }),
        ),
      },
    } as never)
    const program = Effect.scoped(
      Effect.gen(function*() {
        const actor = yield* (createEffectActor as never as (logic: never) => Effect.Effect<object, never, never>)(
          chart as never,
        )
        const stream = yield* Effect.forkScoped(
          Stream.runForEach(signals, (signal) => send(actor as never, { type: signal['_tag'], signal } as never)),
        )
        const streamFailure = Fiber.await(stream).pipe(
          Effect.flatMap((exit) => Exit.isSuccess(exit) ? Effect.never : Effect.failCause(exit.cause)),
        )
        const joined = Effect.matchEffect(join(actor as never), {
          onFailure: (cause) =>
            Failure.die(MachineDefect.make({ message: 'the machine actor ended without an outcome', cause })),
          onSuccess: (value) => Effect.succeed(value),
        })
        const outcome = yield* Effect.raceFirst(joined, streamFailure)
        yield* Fiber.interrupt(stream)
        const streamExit = yield* Fiber.await(stream)
        if (!Exit.isSuccess(streamExit) && !Cause.hasInterruptsOnly(streamExit.cause)) {
          return yield* Effect.failCause(streamExit.cause)
        }
        return outcome
      }),
    )
    return Effect.provide(
      program as never as Effect.Effect<never, never, never>,
      layer as never,
    ) as never as Effect.Effect<never, never, never>
  })
}

interface Next {
  readonly state: Tagged
  readonly events: ReadonlyArray<Tagged>
}
type Rule = (state: Tagged, command: Tagged, moment: Moment) => Result.Result<Next, Tagged>
type Asked = { readonly type: string; readonly answer: (rule: Rule) => Result.Result<Next, Tagged> }
type Told = { readonly now: Tagged; readonly events: ReadonlyArray<Tagged> }
type Reason = { readonly type: string; readonly refusal: Tagged }
type Checked =
  | { readonly status: 'accepted' | 'unhandled' }
  | { readonly status: 'rejected'; readonly rejections: readonly [{ readonly reasons: readonly [Reason] }] }
type Snapshot = { readonly context: Told; readonly check: (event: Asked) => Checked }
type Chart = { readonly resolveState: (at: { readonly value: string; readonly context: Told }) => Snapshot }
type Step = (chart: Chart, from: Snapshot, event: Asked) => readonly [Snapshot, ReadonlyArray<object>]

/** XState finds the answer of the current state, refuses or moves. Nothing is started, and nothing keeps running. */
const recordDecider = (
  { first, rules }: {
    readonly first: Tagged
    readonly rules: ReadonlyArray<readonly [string, ReadonlyArray<readonly [string, Rule]>]>
  },
): Rule => {
  const answering =
    (rule: Rule) => ({ event, reject }: { readonly event: Asked; readonly reject: (reasons: [Reason]) => object }) => {
      const answer = event.answer(rule)
      if (!isSuccess(answer)) return reject([{ type: answer.failure['_tag'], refusal: answer.failure }])
      const { events, state } = answer.success
      return { target: state['_tag'], context: { now: state, events } }
    }
  const chart = (setup({}) as never as Setup).createMachine({
    context: { now: first },
    initial: first['_tag'],
    states: recordOf(
      rules.map(([tag, row]) =>
        [tag, { on: Object.fromEntries(row.map(([command, rule]) => [command, answering(rule)])) }] as const
      ),
    ),
  }) as never as Chart
  const step = transition as never as Step
  return (current, command, moment) => {
    let answered: Result.Result<Next, Tagged> | undefined
    const event = {
      type: command['_tag'],
      answer: (rule: Rule) => answered ??= rule(current, command, moment),
    }
    const from = chart.resolveState({ value: current['_tag'], context: { now: current, events: [] } })
    const checked = from.check(event)
    if (checked.status === 'rejected') return Result.fail(checked.rejections[0].reasons[0].refusal)
    if (checked.status === 'unhandled') {
      throw new TypeError(`"${current['_tag']}" has no answer to "${command['_tag']}"`)
    }
    const [{ context: { events, now } }] = step(chart, from, event)
    return Result.succeed({ state: now, events })
  }
}

/** @internal */
export const bridge = { recordDecider, workState, waitState, makeMachine, callNamespace, serviceLayer, runMachine }

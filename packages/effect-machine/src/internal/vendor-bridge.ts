import { Clock, Duration, Effect, Schema, Stream } from 'effect'
import {
  createEffectActor,
  createEffectLogic,
  join,
  send,
  setupEffect,
} from '../../../../repos/xstate/packages/xstate-effect/src/index.ts'

type TagRecord<Tag extends string> = Readonly<Record<'_tag', Tag>>
type Tagged = TagRecord<string>
type TaggedSchema = Schema.Codec<Tagged, Tagged, never, never>

interface StateSpec {
  readonly work?: {
    readonly run: (state: Tagged) => Effect.Effect<Tagged, Tagged, never>
    readonly answer: Schema.Schema<Tagged>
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
  Failure extends Tagged,
  R,
  const On extends object,
>(
  spec: {
    readonly run: (state: S) => Effect.Effect<Schema.Codec.Encoded<Answer>, Failure, R>
    readonly answer: Answer
    readonly within: (state: S) => Duration.Input
    readonly on: On
  },
): never =>
  opaqueState({
    work: {
      run: spec.run as never as (state: Tagged) => Effect.Effect<Tagged, Tagged, never>,
      answer: spec.answer as never as Schema.Schema<Tagged>,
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

const wrapService = <Live extends object>(live: Live, inside: object): never => {
  const methods = live as never as Readonly<
    Record<string, (...args: never[]) => Effect.Effect<Tagged, Tagged, never>>
  >
  const wrapped: Record<string, (...args: never[]) => Effect.Effect<Tagged, Tagged, never>> = {}
  for (const [name, method] of Object.entries(methods)) {
    wrapped[name] = (...args) =>
      Effect.flatMap(
        inside as never as Effect.Effect<boolean, never, never>,
        () => method(...args),
      )
  }
  return wrapped as never
}

const runWork = (state: StateSpec, stateValue: Tagged): Effect.Effect<Tagged, never, never> => {
  const work = state.work
  if (work === undefined) return Effect.die(new TypeError('a wait state has no work to run'))
  const answer = Schema.decodeUnknownEffect(work.answer) as never as (
    value: Tagged,
  ) => Effect.Effect<Tagged, { readonly message: string }, never>
  return work.run(stateValue).pipe(
    Effect.matchEffect({
      onFailure: (failure) => Effect.succeed(failure),
      onSuccess: (value) =>
        answer(value).pipe(
          Effect.match({
            onFailure: (error) => ({ _tag: 'Undecodable', message: error.message }) as never as Tagged,
            onSuccess: (decoded) => decoded,
          }),
        ),
    }),
  ) as never as Effect.Effect<Tagged, never, never>
}

type Ctx = { readonly now: Tagged }
type DoneEvent = { readonly output: Tagged }
type SignalEvent = { readonly signal: Tagged }
type Setup = { readonly createMachine: (config: never) => never }

const runMachine = <Input, Signal extends Tagged, SignalR>(
  machine: object,
  options: {
    readonly input: Input
    readonly signals: Stream.Stream<Signal, never, SignalR>
    readonly layer: object
  },
  inside: object,
): Effect.Effect<never, never, never> => {
  const built = machines.get(machine)
  if (built === undefined) return Effect.die(new TypeError('Machine.run requires a machine made by Machine.make'))
  const { input, signals, layer } = options
  return Effect.flatMap(Clock.Clock, (clock) => {
    const go = (next: Tagged) => ({ target: next['_tag'], context: { now: next } })
    const first = built.start(input as never)
    const chart = (setupEffect({
      delays: {
        within: ({ context }: { readonly context: Ctx }) => {
          const state = built.states[context.now['_tag']]
          if (state === undefined) throw new TypeError('a machine reached a state that was not declared')
          return Duration.toMillis(state.within(context.now))
        },
      },
    } as never) as never as Setup).createMachine({
      context: { now: first },
      initial: first['_tag'],
      output: ({ context }: { readonly context: Ctx }) => context.now,
      states: {
        ...Object.fromEntries(built.outcomes.map((name) => [name, { type: 'final' }])),
        ...Object.fromEntries(
          Object.entries(built.states).map(([name, state]) => [
            name,
            {
              ...(state.work !== undefined && {
                invoke: {
                  src: createEffectLogic(({ input }: { readonly input: Tagged }) => runWork(state, input)),
                  input: ({ context }: { readonly context: Ctx }) => context.now,
                  onDone: ({ context, event }: { readonly context: Ctx; readonly event: DoneEvent }) =>
                    go(state.decide(context.now, event.output)),
                },
              }),
              after: {
                within: ({ context }: { readonly context: Ctx }) =>
                  go(
                    state.decide(context.now, {
                      _tag: 'TimedOut',
                      at: clock.currentTimeMillisUnsafe(),
                    } as never as Tagged),
                  ),
              },
              on: Object.fromEntries(
                state.signals.map((tag) => [
                  tag,
                  ({ context, event }: { readonly context: Ctx; readonly event: SignalEvent }) =>
                    go(state.decide(context.now, event.signal)),
                ]),
              ),
            },
          ]),
        ),
      },
    } as never)
    const program = Effect.scoped(
      Effect.gen(function*() {
        const actor = yield* (createEffectActor as never as (logic: never) => Effect.Effect<object, never, never>)(
          chart,
        )
        yield* Effect.forkScoped(
          Stream.runForEach(signals, (signal) => send(actor as never, { type: signal['_tag'], signal } as never)),
        )
        return yield* Effect.orDie(join(actor as never))
      }),
    )
    return Effect.provideService(
      Effect.provide(program as never as Effect.Effect<never, never, never>, layer as never),
      inside as never,
      true as never,
    ) as never as Effect.Effect<never, never, never>
  })
}

/** @internal */
export const bridge = { workState, waitState, makeMachine, wrapService, runMachine }

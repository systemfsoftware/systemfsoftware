import { Clock, Effect, FiberSet, Option, Queue, Schema, type Scope, Stream } from 'effect'
import type { Next, Spec, Step } from '../Machine.js'
import {
  type AnyPort,
  type Command,
  type FactOf,
  type JsonSchema,
  type NeedsOf,
  performOf,
  type Tagged,
  type TaggedSchema,
} from '../Port.js'
import { CheckpointRefused, type RevisionConflict, Store, type StoreUnavailable } from '../Store.js'
import { createEngine, type EncodedStep, type Pending, type Turn } from './vendor-bridge.js'

const Saved = Schema.fromJsonString(Schema.Struct({
  version: Schema.Finite,
  nextTransitionIndex: Schema.Int,
  snapshot: Schema.Unknown,
}))

/** `answered` is the key of the work that produced the fact; an outside event has none. */
type Arrival<Fact> =
  | { readonly fact: Fact; readonly answered: string | undefined }
  | { readonly defect: Schema.Defect['Type'] }

const portNamed = <P extends AnyPort>(ports: ReadonlyArray<P>, tag: string): Effect.Effect<P> => {
  const found = ports.find((port) => port.tag === tag)
  return found === undefined
    ? Effect.die(new TypeError(`the machine lists no port named ${tag}`))
    : Effect.succeed(found)
}

const isDone = <State, Commands extends Command, Outcome>(
  step: Step<State, Commands, Outcome>,
): step is Exclude<Step<State, Commands, Outcome>, Next<State, Commands>> => 'outcome' in step

/** @internal */
export const run = <
  State extends TaggedSchema,
  Outcome extends TaggedSchema,
  P extends AnyPort,
  Event extends Tagged,
  R,
>(
  spec: Spec<State, Outcome, ReadonlyArray<P>, Event, R>,
): Effect.Effect<
  Outcome['Type'],
  RevisionConflict | StoreUnavailable | CheckpointRefused,
  Store | NeedsOf<P> | R | Scope.Scope
> =>
  Effect.gen(function*() {
    type Fact = FactOf<P> | Event
    const { id, version, ports, decide } = spec
    const stateJson = Schema.toCodecJson(spec.state)
    const outcomeJson = Schema.toCodecJson(spec.outcome)
    const store = yield* Store
    const arrivals = yield* Queue.unbounded<Arrival<Fact>>()
    const fork = yield* Effect.flatMap(
      FiberSet.make<FactOf<P>>(),
      (fibers) => FiberSet.runtimePromise(fibers)<NeedsOf<P>>(),
    )

    const encodeWork = ({ port, input }: Command) =>
      Effect.flatMap(portNamed(ports, port), (found) =>
        Effect.map(
          Effect.orDie(Schema.encodeUnknownEffect(Schema.toCodecJson(found.input))(input)),
          (json) => ({ port, input: json }),
        ))

    const encode = (step: Step<State['Type'], Command, Outcome['Type']>): Effect.Effect<EncodedStep> =>
      isDone(step)
        ? Effect.map(
          Effect.orDie(Schema.encodeEffect(outcomeJson)(step.outcome)),
          (value) => ({ done: true, value, work: [] }),
        )
        : Effect.all({
          done: Effect.succeed(false),
          value: Effect.orDie(Schema.encodeEffect(stateJson)(step.state)),
          work: Effect.forEach(step.commands, encodeWork),
        })

    const engine = createEngine<FactOf<P>>({
      version,
      instance: id,
      // The yield lets the fiber set own the work before it runs, so closing the scope always waits for it to stop.
      perform: ({ port, input, key }, signal) =>
        fork(
          Effect.andThen(
            Effect.yieldNow,
            Effect.flatMap(portNamed(ports, port), (found) => performOf(found)(input, key)),
          ),
          { signal },
        ),
      onAnswer: (answered, fact) => Queue.offerUnsafe(arrivals, { fact, answered }),
      onDefect: (defect) => Queue.offerUnsafe(arrivals, { defect }),
    })

    const save = (turn: Turn, expected: number) =>
      Effect.flatMap(
        Effect.orDie(Schema.encodeEffect(Saved)({ version, ...turn.snapshot })),
        (body) => store.save({ id, revision: turn.position.revision, body }, expected),
      )

    const refused = (reason: string) => CheckpointRefused.make({ id, reason })

    const readBack = <S extends JsonSchema>(schema: S, json: Schema.Json) =>
      Effect.mapError(Schema.decodeEffect(Schema.toCodecJson(schema))(json), ({ message }) => refused(message))

    const readable = ({ input, port }: Pending): Effect.Effect<void, CheckpointRefused> => {
      const found = ports.find(({ tag }) => tag === port)
      return found === undefined
        ? Effect.fail(refused(`it waits for ${port}, which the machine no longer lists`))
        : Effect.asVoid(readBack(found.input, input))
    }

    const resume = (body: string): Effect.Effect<Turn, CheckpointRefused> =>
      Effect.gen(function*() {
        const saved = yield* Effect.mapError(Schema.decodeEffect(Saved)(body), ({ message }) => refused(message))
        if (saved.version !== version) {
          return yield* refused(`version ${saved.version} saved it, and this is ${version}`)
        }
        const turn = yield* Effect.try({
          try: () => engine.resume(saved),
          catch: () => refused('its snapshot is damaged'),
        })
        yield* Effect.forEach(turn.position.pending, readable)
        return turn
      })

    const drive = (first: Turn, initial: State['Type']) =>
      Effect.gen(function*() {
        let turn = first
        let state = initial
        for (;;) {
          const arrival = yield* Queue.take(arrivals)
          if ('defect' in arrival) return yield* Effect.die(arrival.defect)
          const { fact, answered } = arrival
          if (answered !== undefined && !turn.position.pending.some(({ key }) => key === answered)) continue
          const step = decide(state, fact, yield* Clock.currentTimeMillis)
          const following = turn.advance(yield* encode(step), answered)
          yield* save(following, turn.position.revision)
          yield* Effect.promise(following.start)
          if (isDone(step)) return step.outcome
          turn = following
          state = step.state
        }
      })

    const saved = yield* store.load(id)
    const turn = Option.isSome(saved) ? yield* resume(saved.value.body) : engine.begin(yield* encode(spec.start))
    const { done, value } = turn.position
    if (done) return yield* readBack(spec.outcome, value)
    const state = yield* readBack(spec.state, value)
    if (Option.isNone(saved)) yield* save(turn, 0)
    yield* Effect.promise(turn.start)
    yield* Effect.forkScoped(
      Stream.runForEach(spec.events ?? Stream.empty, (fact) => Queue.offer(arrivals, { fact, answered: undefined })),
    )
    return yield* drive(turn, state)
  })

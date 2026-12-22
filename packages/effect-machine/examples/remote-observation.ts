import { Machine, memoryStore } from '@systemfsoftware/effect-machine'
import { Graph, Observation } from '@systemfsoftware/trace-spec'
import { Array as Arr, Clock, Duration, Effect, Layer, Match, Schema } from 'effect'
import { dual } from 'effect/Function'
import type * as Scope from 'effect/Scope'

/** How often to read, how long the spans must stay unchanged, and how long to try. All must be positive. */
export interface Options {
  readonly interval: Duration.Input
  readonly settle: Duration.Input
  readonly timeout: Duration.Input
}

/** One read of one trace. A source never polls, waits or retries. */
export type TraceSource<R> = (
  traceId: string,
) => Effect.Effect<
  ReadonlyArray<Graph.SpanRecord>,
  Observation.IncompleteObservationError | Observation.TransportObservationError,
  R
>

const Spans = Schema.Array(Graph.SpanRecord)
const SourceError = Schema.Union([Observation.IncompleteObservationError, Observation.TransportObservationError])

const Watching = Schema.TaggedStruct('Watching', { traceId: Schema.String, spans: Spans, addedAt: Schema.Finite })
const Settled = Schema.TaggedStruct('Settled', { spans: Spans })
const TimedOut = Schema.TaggedStruct('TimedOut', { spans: Spans })
const SourceFailed = Schema.TaggedStruct('SourceFailed', { error: SourceError })
const Served = Schema.TaggedStruct('Served', { spans: Spans })

const Read = Machine.read({
  tag: 'Read',
  input: Schema.Struct({ traceId: Schema.String }),
  fact: Schema.Union([Served, SourceFailed]),
})
const Interval = Machine.timer('Interval')
const Deadline = Machine.timer('Deadline')

/** The spans held so far joined with a new read, one for each id, and when that last grew. */
const absorb = (state: typeof Watching.Type, read: typeof Spans.Type, now: number): typeof Watching.Type => {
  const spans = Arr.dedupeWith([...state.spans, ...read], (left, right) => left.spanId === right.spanId)
  return Watching.make({
    traceId: state.traceId,
    spans,
    addedAt: spans.length > state.spans.length ? now : state.addedAt,
  })
}

const unchangedFor = ({ addedAt, spans }: typeof Watching.Type, now: number, settle: number): boolean =>
  spans.length > 0 && now - addedAt >= settle

const observe = (traceId: string, options: Options, startedAt: number) => {
  const interval = Duration.toMillis(options.interval)
  const settle = Duration.toMillis(options.settle)
  const read = Read.make({ traceId })
  const deadline = Deadline.make({ at: startedAt + Duration.toMillis(options.timeout) })
  return Machine.run({
    id: traceId,
    version: 1,
    state: Watching,
    outcome: Schema.Union([Settled, TimedOut, SourceFailed]),
    ports: [Read, Interval, Deadline],
    start: Machine.next({
      state: Watching.make({ traceId, spans: [], addedAt: startedAt }),
      commands: [read, deadline],
    }),
    decide: (state, fact, now) =>
      Match.value(fact).pipe(
        Match.tag('Served', ({ spans }) => {
          const seen = absorb(state, spans, now)
          return Match.value(unchangedFor(seen, now, settle)).pipe(
            Match.when(true, () => Machine.done(Settled.make({ spans: seen.spans }))),
            Match.when(false, () =>
              Machine.next({ state: seen, commands: [Interval.make({ at: now + interval }), deadline] })),
            Match.exhaustive,
          )
        }),
        Match.tag('SourceFailed', (failed) =>
          Machine.done(failed)),
        Match.tag('Interval', () => Machine.next({ state, commands: [read, deadline] })),
        Match.tag('Deadline', () => Machine.done(TimedOut.make({ spans: state.spans }))),
        Match.exhaustive,
      ),
  })
}

const timedOut = (traceId: string, { length }: typeof Spans.Type, options: Options): Observation.ObservationFailure => {
  const settle = Duration.toMillis(options.settle)
  const timeout = Duration.toMillis(options.timeout)
  return length === 0
    ? Observation.EmptyObservationError.make({
      traceId,
      detail: `the remote trace store served no span for trace ${traceId} before the ${timeout}ms timeout`,
    })
    : Observation.IncompleteObservationError.make({
      traceId,
      spanCount: length,
      detail:
        `the remote trace store served ${length} span(s) for trace ${traceId}, which never stayed unchanged for ${settle}ms before the ${timeout}ms timeout`,
    })
}

class Source extends Machine.ReadOnly<Source, { readonly read: TraceSource<never> }>()(
  '@systemfsoftware/effect-machine/examples/remote-observation/Source',
) {}

const answers = Read.readLayer(({ traceId }) =>
  Effect.flatMap(Source, (source) => source.read(traceId)).pipe(
    Effect.match({
      onSuccess: (spans) => Served.make({ spans }),
      onFailure: (error) => SourceFailed.make({ error }),
    }),
  )
)

const collect = (traceId: string, options: Options) =>
  Effect.flatMap(Clock.currentTimeMillis, (startedAt) => observe(traceId, options, startedAt)).pipe(
    Effect.orDie,
    Effect.flatMap((outcome) =>
      Match.value(outcome).pipe(
        Match.tag('Settled', ({ spans }) => Effect.succeed(spans)),
        Match.tag('TimedOut', ({ spans }) => Effect.fail(timedOut(traceId, spans, options))),
        Match.tag('SourceFailed', ({ error }) => Effect.fail(error)),
        Match.exhaustive,
      )
    ),
  )

const requirePositive = ({ interval, settle, timeout }: Options): Effect.Effect<void> => {
  const [every, quiet, limit] = [interval, settle, timeout].map((input) => Duration.toMillis(input))
  return Arr.every([interval, settle, timeout], (input) => Duration.toMillis(input) > 0)
    ? Effect.void
    : Effect.die(
      new Error(
        `remote observation durations must be positive milliseconds: interval=${every}, settle=${quiet}, timeout=${limit}`,
      ),
    )
}

/**
 * Reads the source every `interval`, keeps every span it has seen, and answers once that set has stayed unchanged for
 * `settle`. The `timeout` ends it with a typed error, and a failure of the source ends it at once, unchanged.
 */
export const layer: {
  (
    options: Options,
  ): <R>(source: TraceSource<R>) => Layer.Layer<Observation.Observation, never, Exclude<R, Scope.Scope>>
  <R>(source: TraceSource<R>, options: Options): Layer.Layer<Observation.Observation, never, Exclude<R, Scope.Scope>>
} = dual(2, <R>(source: TraceSource<R>, options: Options) =>
  Layer.effect(
    Observation.Observation,
    Effect.map(Effect.andThen(requirePositive(options), Effect.context<R>()), (context) => {
      const reads = Layer.provide(
        answers,
        Layer.succeed(Source, { read: (traceId) => Effect.provideContext(source(traceId), context) }),
      )
      return { collect: (traceId) => Effect.provide(collect(traceId, options), [reads, memoryStore]) }
    }),
  ))

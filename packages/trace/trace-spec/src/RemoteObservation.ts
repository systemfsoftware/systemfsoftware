import { Machine } from '@systemfsoftware/effect-machine'
import { Clock, Duration, Effect, Layer, Match, Result, Stream } from 'effect'
import { absurd, dual } from 'effect/Function'
import type * as Scope from 'effect/Scope'
import {
  EmptyObservationError,
  IncompleteObservationError,
  Observation,
  type ObservationFailure,
  TransportObservationError,
} from './Observation.service.js'
import { Absent, Failed, Polling, Served, Settled, Unfinished, Waiting, Watch } from './RemoteObservation.schema.js'
import {
  ObservedSpans,
  SettleRemoteRead,
  settleRemoteRead,
  type SettleRemoteReadDecision,
} from './settle-remote-read.workflow.js'
import { SpanRecord } from './TraceGraph.schema.js'

/**
 * The cadence of the poll, the quiet window the observed span set must hold
 * before the read is trusted, and the deadline the whole poll runs under.
 * Durations are refused unless they are positive, at layer construction.
 */
export interface Options {
  readonly interval: Duration.Input
  readonly settle: Duration.Input
  readonly timeout: Duration.Input
}

/**
 * One read against one store: the spans that store currently holds for a trace
 * id, or the store's own transport or unfinished answer. A source never polls,
 * waits, or retries — the cadence belongs to {@link layer}.
 */
export type TraceSource<R> = (
  traceId: string,
) => Effect.Effect<ReadonlyArray<SpanRecord>, IncompleteObservationError | TransportObservationError, R>

class Source extends Machine.Service<Source, {
  readonly read: (
    traceId: string,
  ) => Effect.Effect<typeof Served.Type, IncompleteObservationError | TransportObservationError>
}>()('@systemfsoftware/trace-spec/RemoteObservation/Source') {}

interface Windows {
  readonly interval: number
  readonly settle: number
  readonly timeout: number
}

const windowsOf = ({ interval, settle, timeout }: Options): Windows => ({
  interval: Duration.toMillis(interval),
  settle: Duration.toMillis(settle),
  timeout: Duration.toMillis(timeout),
})

const tooLate = ({ spans }: ObservedSpans) => spans.length === 0 ? Absent.make({}) : Unfinished.make({ spans })

const decodeFailure = (traceId: string, message: string): TransportObservationError =>
  TransportObservationError.make({ traceId, source: 'remote trace store', detail: message })

const judge = (watch: typeof Watch.Type, { at, spans }: typeof Served.Type, { settle, timeout }: Windows) => {
  const elapsed = at - watch.startedAt
  const command = SettleRemoteRead.make({
    observed: watch.observed,
    read: spans,
    elapsedMillis: elapsed,
    settleMillis: settle,
    timeoutMillis: timeout,
  })
  const decision = Result.getOrElse(
    settleRemoteRead(command),
    (never: never) => absurd<SettleRemoteReadDecision>(never),
  )
  return Match.valueTags(decision, {
    ReadSettled: ({ observation }) => Settled.make({ spans: observation.spans }),
    ReadAbsent: ({ observation }) => tooLate(observation),
    ReadUnfinished: ({ observation }) => tooLate(observation),
    ReadStillGrowing: ({ observation }) => Waiting.make({ watch: { ...watch, observed: observation } }),
  })
}

const watching = (windows: Windows) =>
  Machine.make({
    outcomes: [Settled, Absent, Unfinished, Failed],
    start: ({ startedAt, traceId }: { readonly traceId: string; readonly startedAt: number }) =>
      Polling.make({ watch: { traceId, startedAt, observed: { spans: [], addedAtMillis: 0 } }, elapsed: 0 }),
    states: {
      Polling: Machine.work(Polling, {
        run: ({ watch }) => Source.use((source) => source.read(watch.traceId)),
        answer: Served,
        within: ({ elapsed }) => windows.timeout - elapsed,
        on: {
          Served: (state, served) => judge(state.watch, served, windows),
          IncompleteObservationError: (_state, error) => Failed.make({ error }),
          TransportObservationError: (_state, error) => Failed.make({ error }),
          Undecodable: (state, undecodable) =>
            Failed.make({ error: decodeFailure(state.watch.traceId, undecodable.message) }),
          TimedOut: (state) => tooLate(state.watch.observed),
        },
      }),
      Waiting: Machine.wait(Waiting, {
        signals: [],
        within: () => windows.interval,
        on: {
          TimedOut: (state, { at }) => {
            const elapsed = at - state.watch.startedAt
            return elapsed >= windows.timeout
              ? tooLate(state.watch.observed)
              : Polling.make({ watch: state.watch, elapsed })
          },
        },
      }),
    },
  })

const absence = (traceId: string, { timeout }: Windows) =>
  EmptyObservationError.make({
    traceId,
    detail: `the remote trace store served no span for trace ${traceId} before the ${timeout}ms timeout`,
  })

const incompleteness = (traceId: string, spanCount: number, { settle, timeout }: Windows) =>
  IncompleteObservationError.make({
    traceId,
    spanCount,
    detail:
      `the remote trace store served ${spanCount} span(s) for trace ${traceId}, which never stayed unchanged for ${settle}ms before the ${timeout}ms timeout`,
  })

const collect = (
  traceId: string,
  windows: Windows,
  layer: Layer.Layer<Source>,
): Effect.Effect<ReadonlyArray<SpanRecord>, ObservationFailure> =>
  Effect.gen(function*() {
    const startedAt = yield* Clock.currentTimeMillis
    const outcome = yield* Machine.run(watching(windows), {
      input: { traceId, startedAt },
      signals: Stream.empty,
      layer,
    })
    return yield* Match.value(outcome).pipe(
      Match.tag('Settled', ({ spans }) => Effect.succeed(spans)),
      Match.tag('Absent', () => Effect.fail(absence(traceId, windows))),
      Match.tag('Unfinished', ({ spans }) => Effect.fail(incompleteness(traceId, spans.length, windows))),
      Match.tag('Failed', ({ error }) => Effect.fail(error)),
      Match.exhaustive,
    )
  })

const requirePositive = ({ interval, settle, timeout }: Windows): Effect.Effect<void> =>
  Math.min(interval, settle, timeout) > 0 ? Effect.void : Effect.die(
    new Error(
      `remote observation durations must be positive milliseconds: interval=${interval}, settle=${settle}, timeout=${timeout}`,
    ),
  )

/**
 * The `Observation` service over one trace source. `collect` reads the source at
 * `options.interval`, keeps every span it has seen keyed by span id, and answers
 * when that union has stayed unchanged for `options.settle`; a trace the store
 * never served is `EmptyObservationError`, one that never settled is
 * `IncompleteObservationError`, and the source's own failure ends the poll
 * immediately, unchanged. Provides `Observation` alone and requires exactly what
 * the source requires (`Scope.Scope` is supplied by the layer machinery, as
 * every Effect layer constructor scopes it away).
 */
export const layer: {
  (options: Options): <R>(source: TraceSource<R>) => Layer.Layer<Observation, never, Exclude<R, Scope.Scope>>
  <R>(source: TraceSource<R>, options: Options): Layer.Layer<Observation, never, Exclude<R, Scope.Scope>>
} = dual(
  2,
  <R>(source: TraceSource<R>, options: Options): Layer.Layer<Observation, never, Exclude<R, Scope.Scope>> =>
    Layer.effect(
      Observation,
      Effect.map(Effect.andThen(requirePositive(windowsOf(options)), Effect.context<R>()), (context) => {
        const windows = windowsOf(options)
        const live = Source.layer({
          read: (traceId) =>
            source(traceId).pipe(
              Effect.flatMap((spans) => Effect.map(Clock.currentTimeMillis, (at) => Served.make({ spans, at }))),
              Effect.provideContext(context),
            ),
        })
        return { collect: (traceId) => collect(traceId, windows, live) }
      }),
    ),
)

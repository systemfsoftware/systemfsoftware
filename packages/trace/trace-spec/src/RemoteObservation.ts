import { Workflow } from '@systemfsoftware/effect-cell-types'
import { Machine, Transition, type TransitionDirective } from '@systemfsoftware/effect-machine'
import { Clock, Context, Duration, Effect, Layer, Match, Option, Result, Schema } from 'effect'
import { absurd, dual } from 'effect/Function'
import type * as Scope from 'effect/Scope'
import {
  type Collector,
  EmptyObservationError,
  IncompleteObservationError,
  Observation,
  type ObservationFailure,
  TransportObservationError,
} from './Observation.service.js'
import {
  ObservedSpans,
  SettleRemoteRead,
  settleRemoteRead,
  type SettleRemoteReadDecision,
} from './settle-remote-read.workflow.js'
import { SpanRecord } from './TraceGraph.schema.js'

export interface Options {
  readonly interval: Duration.Input
  readonly settle: Duration.Input
  readonly timeout: Duration.Input
}

export type SourceError = IncompleteObservationError | TransportObservationError

/**
 * One read against one store: the spans that store currently holds for a trace
 * id, or the store's own transport or unfinished answer. A source never polls,
 * waits, or retries — the cadence belongs to {@link layer}.
 */
export type TraceSource<R> = (
  traceId: string,
) => Effect.Effect<ReadonlyArray<SpanRecord>, SourceError, R>

const FailureSchema = Schema.Union([
  Schema.instanceOf(IncompleteObservationError),
  Schema.instanceOf(TransportObservationError),
  Schema.instanceOf(Schema.SchemaError),
])

const PollingContext = Schema.Struct({
  traceId: Schema.String,
  startedAtMillis: Schema.Finite,
  deadlineAtMillis: Schema.Finite,
  intervalMillis: Schema.Finite,
  settleMillis: Schema.Finite,
  timeoutMillis: Schema.Finite,
  observed: ObservedSpans,
})
type PollingContext = typeof PollingContext.Type

const WaitingContext = Schema.Struct({
  traceId: Schema.String,
  startedAtMillis: Schema.Finite,
  deadlineAtMillis: Schema.Finite,
  intervalMillis: Schema.Finite,
  settleMillis: Schema.Finite,
  timeoutMillis: Schema.Finite,
  observed: ObservedSpans,
  nextPollAtMillis: Schema.Finite,
})
type WaitingContext = typeof WaitingContext.Type

const SettledContext = Schema.Struct({ spans: Schema.Array(SpanRecord) })
type SettledContext = typeof SettledContext.Type

const AbsentContext = Schema.Struct({
  traceId: Schema.String,
  timeoutMillis: Schema.Finite,
})
type AbsentContext = typeof AbsentContext.Type

const UnfinishedContext = Schema.Struct({
  traceId: Schema.String,
  spanCount: Schema.Finite,
  settleMillis: Schema.Finite,
  timeoutMillis: Schema.Finite,
})
type UnfinishedContext = typeof UnfinishedContext.Type

const FailedContext = Schema.Struct({ error: FailureSchema })
type FailedContext = typeof FailedContext.Type

const ReadFact = Schema.Union([
  Schema.TaggedStruct('Response', {
    payload: Schema.Array(SpanRecord),
    startedAtMillis: Schema.Finite,
    completedAtMillis: Schema.Finite,
  }),
  Schema.TaggedStruct('DeadlineElapsed', {
    startedAtMillis: Schema.Finite,
    completedAtMillis: Schema.Finite,
  }),
])
type ReadFact = typeof ReadFact.Type

const States = {
  Polling: PollingContext,
  Waiting: WaitingContext,
  Settled: SettledContext,
  Absent: AbsentContext,
  Unfinished: UnfinishedContext,
  Failed: FailedContext,
}

type RemoteDirective =
  | TransitionDirective<'Polling', PollingContext>
  | TransitionDirective<'Waiting', WaitingContext>
  | TransitionDirective<'Settled', SettledContext>
  | TransitionDirective<'Absent', AbsentContext>
  | TransitionDirective<'Unfinished', UnfinishedContext>
  | TransitionDirective<'Failed', FailedContext>

const Input = Schema.Struct({
  traceId: Schema.String,
  startedAtMillis: Schema.Finite,
  intervalMillis: Schema.Finite,
  settleMillis: Schema.Finite,
  timeoutMillis: Schema.Finite,
})

const settlementOf = (command: SettleRemoteRead): SettleRemoteReadDecision =>
  Result.match(settleRemoteRead.decide(command), {
    onFailure: (unreachable: never): SettleRemoteReadDecision => absurd(unreachable),
    onSuccess: (decision): SettleRemoteReadDecision => decision,
  })

const pollingContextOf = (
  context: PollingContext | WaitingContext,
  observed: PollingContext['observed'],
): PollingContext => ({
  traceId: context.traceId,
  startedAtMillis: context.startedAtMillis,
  deadlineAtMillis: context.deadlineAtMillis,
  intervalMillis: context.intervalMillis,
  settleMillis: context.settleMillis,
  timeoutMillis: context.timeoutMillis,
  observed,
})

const waitingContextOf = (
  context: PollingContext | WaitingContext,
  observed: WaitingContext['observed'],
  nextPollAtMillis: number,
): WaitingContext => ({
  ...pollingContextOf(context, observed),
  nextPollAtMillis,
})

const transitionOf = (
  outcome: SettleRemoteReadDecision,
  context: PollingContext | WaitingContext,
  completedAtMillis: number,
): RemoteDirective =>
  Match.value(outcome).pipe(
    Match.tagsExhaustive({
      ReadSettled: ({ observation }): RemoteDirective => Transition.to('Settled', { spans: observation.spans }),
      ReadAbsent: (): RemoteDirective =>
        Transition.to('Absent', {
          traceId: context.traceId,
          timeoutMillis: context.timeoutMillis,
        }),
      ReadUnfinished: ({ observation }): RemoteDirective =>
        Transition.to('Unfinished', {
          traceId: context.traceId,
          spanCount: observation.spans.length,
          settleMillis: context.settleMillis,
          timeoutMillis: context.timeoutMillis,
        }),
      ReadStillGrowing: ({ observation }): RemoteDirective =>
        Transition.to(
          'Waiting',
          waitingContextOf(
            context,
            observation,
            completedAtMillis + context.intervalMillis,
          ),
        ),
    }),
  )

const PollDecision = Workflow.make({
  command: Schema.Struct({ context: PollingContext, value: ReadFact }),
  decision: Transition.directiveSchema(States),
  error: Schema.Never,
  decide: ({ context, value }) => {
    const elapsedMillis = value._tag === 'DeadlineElapsed'
      ? context.deadlineAtMillis - context.startedAtMillis
      : value.completedAtMillis - context.startedAtMillis
    const outcome = settlementOf(
      SettleRemoteRead.make({
        observed: context.observed,
        read: value._tag === 'Response' ? value.payload : [],
        elapsedMillis,
        settleMillis: context.settleMillis,
        timeoutMillis: context.timeoutMillis,
        deadlineElapsed: value._tag === 'DeadlineElapsed',
      }),
    )
    return Result.succeed(transitionOf(outcome, context, value.completedAtMillis))
  },
})

const DeadlineDecision = Workflow.make({
  command: WaitingContext,
  decision: Transition.directiveSchema(States),
  error: Schema.Never,
  decide: (context) => {
    const outcome = settlementOf(
      SettleRemoteRead.make({
        observed: context.observed,
        read: [],
        elapsedMillis: context.deadlineAtMillis - context.startedAtMillis,
        settleMillis: context.settleMillis,
        timeoutMillis: context.timeoutMillis,
        deadlineElapsed: true,
      }),
    )
    return Result.succeed(transitionOf(outcome, context, context.deadlineAtMillis))
  },
})

const readFact = <R>(
  source: TraceSource<R>,
): (context: PollingContext) => Effect.Effect<ReadFact, SourceError, R> =>
(context) =>
  Effect.gen(function*() {
    const startedAtMillis = yield* Clock.currentTimeMillis
    const remainingMillis = context.deadlineAtMillis - startedAtMillis
    if (remainingMillis <= 0) {
      return { _tag: 'DeadlineElapsed' as const, startedAtMillis, completedAtMillis: startedAtMillis }
    }
    const attempted = yield* Effect.timeoutOption(source(context.traceId), remainingMillis)
    const completedAtMillis = yield* Clock.currentTimeMillis
    return Option.isNone(attempted)
      ? { _tag: 'DeadlineElapsed' as const, startedAtMillis, completedAtMillis }
      : {
        _tag: 'Response' as const,
        payload: attempted.value,
        startedAtMillis,
        completedAtMillis,
      }
  })

const observationMachine = <R>(source: TraceSource<R>) => {
  const draft = Machine.define({
    id: 'remote-observation',
    version: 1,
    input: Input,
    states: States,
    initial: 'Polling',
    final: ['Settled', 'Absent', 'Unfinished', 'Failed'],
    events: {},
    context: (input) => ({
      traceId: input.traceId,
      startedAtMillis: input.startedAtMillis,
      deadlineAtMillis: input.startedAtMillis + input.timeoutMillis,
      intervalMillis: input.intervalMillis,
      settleMillis: input.settleMillis,
      timeoutMillis: input.timeoutMillis,
      observed: { spans: [], addedAtMillis: 0 },
    }),
    onRejected: () => Effect.void,
  })
  const wired = Machine.wire(draft, {
    Polling: () =>
      Machine.read({
        run: readFact(source),
        decode: ReadFact,
        decide: PollDecision,
        onTaskError: (error) =>
          Transition.to('Failed', {
            error: error as FailedContext['error'],
          }),
      }),
    Waiting: () =>
      Machine.entries(
        Machine.after({
          name: 'interval',
          at: (context) => context.nextPollAtMillis,
          to: (context) => Transition.to('Polling', pollingContextOf(context, context.observed)),
        }),
        Machine.after({
          name: 'deadline',
          at: (context) => context.deadlineAtMillis,
          decide: DeadlineDecision,
        }),
      ),
  })
  return Machine.finalize(wired, {
    Settled: (context) => Result.succeed(context.spans),
    Absent: (context) =>
      Result.fail(EmptyObservationError.make({
        traceId: context.traceId,
        detail:
          `the remote trace store served no span for trace ${context.traceId} before the ${context.timeoutMillis}ms timeout`,
      })),
    Unfinished: (context) =>
      Result.fail(IncompleteObservationError.make({
        traceId: context.traceId,
        spanCount: context.spanCount,
        detail:
          `the remote trace store served ${context.spanCount} span(s) for trace ${context.traceId}, which never stayed unchanged for ${context.settleMillis}ms before the ${context.timeoutMillis}ms timeout`,
      })),
    Failed: (context) => Result.fail(context.error),
  })
}

const millisOf = (input: Duration.Input): number => Duration.toMillis(input)

const windowsOf = (options: Options) => ({
  intervalMillis: millisOf(options.interval),
  settleMillis: millisOf(options.settle),
  timeoutMillis: millisOf(options.timeout),
})

const nonPositive = (options: Options): boolean =>
  [options.interval, options.settle, options.timeout].some((input) => millisOf(input) <= 0)

const requirePositive = (options: Options): Effect.Effect<void> =>
  nonPositive(options)
    ? Effect.die(
      new Error(
        `remote observation durations must be positive milliseconds: interval=${millisOf(options.interval)}, settle=${
          millisOf(options.settle)
        }, timeout=${millisOf(options.timeout)}`,
      ),
    )
    : Effect.void

const collector = <R>(source: TraceSource<R>, options: Options, context: Context.Context<R>): Collector => {
  const machine = observationMachine(source)
  const windows = windowsOf(options)
  return {
    collect: (traceId) =>
      Effect.gen(function*() {
        const startedAtMillis = yield* Clock.currentTimeMillis
        return yield* Machine.runUntilFinal(machine, {
          traceId,
          startedAtMillis,
          ...windows,
        })
      }).pipe(
        Effect.scoped,
        Effect.provideContext(context),
      ) as Effect.Effect<ReadonlyArray<SpanRecord>, ObservationFailure, never>,
  }
}

export const layer: {
  (options: Options): <R>(source: TraceSource<R>) => Layer.Layer<Observation, never, Exclude<R, Scope.Scope>>
  <R>(source: TraceSource<R>, options: Options): Layer.Layer<Observation, never, Exclude<R, Scope.Scope>>
} = dual(
  2,
  <R>(source: TraceSource<R>, options: Options): Layer.Layer<Observation, never, Exclude<R, Scope.Scope>> =>
    Layer.effectContext(
      Effect.map(
        Effect.andThen(requirePositive(options), Effect.context<R>()),
        (context) => Context.make(Observation, collector(source, options, context)),
      ),
    ),
)

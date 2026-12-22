import { Graph, Observation, RemoteObservation } from '@systemfsoftware/trace-spec'
import { it } from '@systemfsoftware/vitest'
import { Clock, Duration, Effect, Exit, Fiber, Match } from 'effect'
import { TestClock } from 'effect/testing'

const spanOf = (traceId: string, spanId: string) => ({
  traceId,
  spanId,
  parentSpanId: null,
  name: 'operation',
  status: 'ok' as const,
  errorType: null,
  startMillis: 0,
  durationMillis: 1,
  attributes: {},
  events: [],
  links: [],
})

const options = {
  interval: Duration.millis(10),
  settle: Duration.millis(50),
  timeout: Duration.millis(100),
}

const laterOptions = {
  interval: Duration.millis(50),
  settle: Duration.millis(50),
  timeout: Duration.millis(100),
}

const drive = <A>(program: Effect.Effect<A, never, never>, millis: number) =>
  Effect.gen(function*() {
    const fiber = yield* Effect.forkChild(program)
    let exit = fiber.pollUnsafe()
    for (let tick = 0; tick < millis && exit === undefined; tick++) {
      yield* TestClock.adjust(Duration.millis(1))
      yield* Effect.yieldNow
      exit = fiber.pollUnsafe()
    }
    if (exit === undefined) {
      yield* Fiber.interrupt(fiber)
      return yield* Fiber.await(fiber)
    }
    return exit
  })

const outcomeOf = <A>(exit: Exit.Exit<A>) =>
  Exit.match(exit, {
    onSuccess: (result) => result,
    onFailure: () => ({ ok: false as const, tag: 'Unfinished' }),
  })

const failureSummary = (error: Observation.ObservationFailure) =>
  Match.value(error).pipe(
    Match.tag('TransportObservationError', (failure) => ({
      ok: false as const,
      tag: 'TransportObservationError',
      detail: failure.detail,
    })),
    Match.tag('IncompleteObservationError', (failure) => ({
      ok: false as const,
      tag: 'IncompleteObservationError',
      spanCount: failure.spanCount,
    })),
    Match.tag('EmptyObservationError', () => ({ ok: false as const, tag: 'EmptyObservationError' })),
    Match.exhaustive,
  )

const summaryOf = (program: Effect.Effect<ReadonlyArray<Graph.SpanRecord>, Observation.ObservationFailure>) =>
  Effect.match(program, {
    onFailure: failureSummary,
    onSuccess: (spans) => ({ ok: true as const, spans }),
  })

const collected = (source: RemoteObservation.TraceSource<never>, layerOptions: typeof options) => {
  const layer = RemoteObservation.layer(source, layerOptions)
  return Effect.gen(function*() {
    const observation = yield* Observation.Observation
    return yield* observation.collect('trace-1')
  }).pipe(Effect.provide(layer))
}

const malformedSource = (events: Array<string>): RemoteObservation.TraceSource<never> => (traceId) =>
  Effect.sync(() => {
    events.push('read')
    const span = spanOf(traceId, 'bad-span')
    Reflect.deleteProperty(span, 'parentSpanId')
    return [span]
  })

const deadlineSource = (events: Array<string>): RemoteObservation.TraceSource<never> => (traceId) =>
  Effect.gen(function*() {
    events.push(`start:${yield* Clock.currentTimeMillis}`)
    yield* Effect.sleep(Duration.millis(100))
    events.push(`return:${yield* Clock.currentTimeMillis}`)
    return [spanOf(traceId, 's1')]
  })

const laterDeadlineSource =
  (events: Array<string>, reads: { count: number }): RemoteObservation.TraceSource<never> => (traceId) =>
    Effect.gen(function*() {
      reads.count += 1
      const read = reads.count
      events.push(`start:${read}:${yield* Clock.currentTimeMillis}`)
      if (read === 2) yield* Effect.sleep(Duration.millis(50))
      events.push(`return:${read}:${yield* Clock.currentTimeMillis}`)
      return read === 1
        ? [spanOf(traceId, 's1')]
        : [spanOf(traceId, 's1'), spanOf(traceId, 's2')]
    })

const stalledSource = (events: Array<string>): RemoteObservation.TraceSource<never> => (traceId) =>
  Effect.gen(function*() {
    events.push(`start:${yield* Clock.currentTimeMillis}`)
    return yield* Effect.never.pipe(
      Effect.onInterrupt(() =>
        Effect.map(Clock.currentTimeMillis, (at) => {
          events.push(`interrupt:${at}`)
        })
      ),
      Effect.as([spanOf(traceId, 's1')]),
    )
  })

it('Should_ReportAnUndecodableAnswer_When_TheStoreReturnsMalformedSpans', function*({ expect }) {
  const events: Array<string> = []
  const result = yield* summaryOf(collected(malformedSource(events), options))
  yield* expect({ events, result }).toEqual({
    events: ['read'],
    result: {
      ok: false,
      tag: 'TransportObservationError',
      detail: 'Missing key\n  at ["spans"][0]["parentSpanId"]',
    },
  })
})

it('Should_JudgeARead_When_ItFinishesAtTheDeadline', function*({ expect }) {
  const events: Array<string> = []
  const exit = yield* drive(summaryOf(collected(deadlineSource(events), options)), 120)
  yield* expect({ events, result: outcomeOf(exit) }).toEqual({
    events: ['start:0', 'return:100'],
    result: { ok: false, tag: 'IncompleteObservationError', spanCount: 1 },
  })
})

it('Should_JudgeALaterRead_When_ItFinishesAtTheDeadline', function*({ expect }) {
  const events: Array<string> = []
  const reads = { count: 0 }
  const exit = yield* drive(summaryOf(collected(laterDeadlineSource(events, reads), laterOptions)), 140)
  yield* expect({ events, result: outcomeOf(exit) }).toEqual({
    events: ['start:1:0', 'return:1:0', 'start:2:50', 'return:2:100'],
    result: { ok: false, tag: 'IncompleteObservationError', spanCount: 2 },
  })
})

it('Should_InterruptARead_When_ItOutlivesTheDeadline', function*({ expect }) {
  const events: Array<string> = []
  const exit = yield* drive(summaryOf(collected(stalledSource(events), options)), 120)
  yield* expect({ events, result: outcomeOf(exit) }).toEqual({
    events: ['start:0', 'interrupt:100'],
    result: { ok: false, tag: 'EmptyObservationError' },
  })
})

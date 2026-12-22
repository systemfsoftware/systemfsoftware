import { Graph, Observation, RemoteObservation } from '@systemfsoftware/trace-spec'
import { describe, it } from '@systemfsoftware/vitest'
import { Cause, Clock, Context, Duration, Effect, Fiber, Layer, Ref } from 'effect'
import { TestClock } from 'effect/testing'
import * as OnMachine from '../examples/remote-observation.js'

const span = (spanId: string): Graph.SpanRecord => ({
  traceId: 'trace-1',
  spanId,
  parentSpanId: null,
  name: 'remote.span',
  status: 'ok',
  errorType: null,
  startMillis: 0,
  durationMillis: 1,
  attributes: { attempt: 1 },
  events: [],
  links: [],
})

const [a, b, c] = [span('a'), span('b'), span('c')]
const options = { interval: 10, settle: 25, timeout: 100 }
const refused = Observation.TransportObservationError.make({ traceId: 'trace-1', source: 'store', detail: 'HTTP 503' })

type Answer = ReturnType<RemoteObservation.TraceSource<never>>
type Script = (read: number) => Answer

const served = (...spans: ReadonlyArray<Graph.SpanRecord>): Answer => Effect.succeed(spans)
const inOrder = (first: ReadonlyArray<Answer>, then: Answer): Script => (read) => first[read] ?? then

const scripts: ReadonlyArray<readonly [name: string, script: Script]> = [
  ['the trace is already whole', () => served(a, b)],
  ['spans arrive late', inOrder([served(), served(a), served(a, b)], served(a, b))],
  ['a later read drops spans', inOrder([served(a), served(b)], served(c))],
  ['a read repeats a span', () => served(a, a, b)],
  ['the trace never appears', () => served()],
  ['the trace never stops growing', (read) => served(span(`grown-${read}`))],
  ['the store fails at once', () => Effect.fail(refused)],
  ['the store fails after serving', inOrder([served(a)], Effect.fail(refused))],
  ['the first read hangs', () => Effect.never],
  ['a later read hangs', inOrder([served(a)], Effect.never)],
  ['each read is slow', () => Effect.delay(served(a), 7)],
]

type Subject = (source: RemoteObservation.TraceSource<never>, given: RemoteObservation.Options) => Layer.Layer<
  Observation.Observation
>

const onItsOwn: Subject = (source, given) => RemoteObservation.layer(source, given)
const onAMachine: Subject = (source, given) => OnMachine.layer(source, given)

/** What a caller sees: the answer, when it came, and when the store was read. */
const seen = (subject: Subject, script: Script) =>
  Effect.gen(function*() {
    const readAt = yield* Ref.make<ReadonlyArray<number>>([])
    const startedAt = yield* Clock.currentTimeMillis
    const elapsed = Effect.map(Clock.currentTimeMillis, (now) => now - startedAt)
    const source = () =>
      Effect.flatMap(elapsed, (at) =>
        Effect.flatMap(Ref.getAndUpdate(readAt, (all) => [...all, at]), (all) => script(all.length)))
    const context = yield* Layer.build(subject(source, options))
    const running = yield* Effect.forkChild(
      Effect.flatMap(Effect.result(Context.get(context, Observation.Observation).collect('trace-1')), (answer) =>
        Effect.map(elapsed, (at) => ({ answer, at }))),
    )
    yield* Effect.forEach(Array.from({ length: 200 }), () =>
      TestClock.adjust(1), { discard: true })
    return { ...(yield* Fiber.join(running)), readAt: yield* Ref.get(readAt) }
  })

describe('RemoteObservation on a machine', () => {
  it.each(scripts)('Should_MatchTheOriginal_When_StoreIsRead', function*([, script], { expect }) {
    const original = yield* seen(onItsOwn, script)
    const ported = yield* seen(onAMachine, script)
    yield* expect(ported).toEqual(original)
  })

  it('Should_RefuseToStart_When_DurationIsNotPositive', function*({ expect }) {
    const refusal = (subject: Subject) =>
      Layer.build(subject(() => served(), { ...options, settle: Duration.zero })).pipe(
        Effect.sandbox,
        Effect.flip,
        Effect.map((cause) => Cause.prettyErrors(cause).map(({ message }) => message)),
      )
    const ported = yield* refusal(onAMachine)
    yield* expect(ported).toEqual(yield* refusal(onItsOwn))
  })
})

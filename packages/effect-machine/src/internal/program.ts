import * as Cause from 'effect/Cause'
import * as Data from 'effect/Data'
import * as DateTime from 'effect/DateTime'
import * as Effect from 'effect/Effect'
import * as ErrorReporter from 'effect/ErrorReporter'
import type * as HttpRouter from 'effect/http/HttpRouter'
import type * as HttpServer from 'effect/http/HttpServer'
import * as Layer from 'effect/Layer'
import * as Logger from 'effect/Logger'
import * as Schedule from 'effect/Schedule'
import * as Schema from 'effect/Schema'
import * as Stream from 'effect/Stream'
import type { Domain, Happened } from '../Domain.js'
import * as Store from '../Store.js'
import type { Tagged } from '../TaggedData.js'
import { bridge } from './vendor-bridge.js'

/** @internal */
export type ReflectedDomain = Domain<
  Tagged,
  Tagged,
  Readonly<Record<string, Tagged>>,
  Happened<Tagged, Tagged>,
  Tagged,
  never
>
/** @internal */
export interface ReflectedRun {
  readonly machine: object
  readonly input: object
}

/**
 * What a program is at run time. Its types are checked where it is put together, so here they are wide.
 *
 * @internal
 */
export interface Assembled {
  readonly domain: ReflectedDomain | undefined
  readonly running: Readonly<Record<string, ReflectedRun>>
  readonly web: Web | undefined
}

interface Web {
  readonly routes: Layer.Layer<never, never, Store.Store | HttpRouter.HttpRouter>
  /** The same routes on a server that listens. */
  readonly listening: Layer.Layer<never, never, Store.Store | HttpServer.HttpServer>
}

class WorkFailed extends Data.TaggedError('@systemfsoftware/effect-machine/internal/program/WorkFailed')<{
  readonly work: string
  readonly cause: object
}> {
  override readonly [ErrorReporter.severity] = 'Error' as const
  override message = `${this.work} failed`
  override readonly [ErrorReporter.attributes] = ErrorReporter.getAttributes(this.cause)
  override readonly [ErrorReporter.ignore] = ErrorReporter.isIgnored(this.cause)
}

/** @internal */
export const report = (failed: { readonly work: string; readonly cause: object }) =>
  new WorkFailed(failed).pipe(Cause.fail, ErrorReporter.report)

/**
 * The reporter of a program that brings none, so that no failure is lost. Effect reports a declared reply at `Info`: a
 * refusal is an answer, so it is not logged.
 *
 * @internal
 */
export const logged = ErrorReporter.layer([
  ErrorReporter.make(({ cause, error, fiber, severity, timestamp }) => {
    if (severity === 'Info' && !Cause.hasDies(cause)) return
    const date = DateTime.toDateUtc(DateTime.makeUnsafe(Number(timestamp / 1_000_000n)))
    for (const logger of fiber.getRef(Logger.CurrentLoggers)) {
      logger.log({ message: [error.message], logLevel: 'Error', cause, fiber, date })
    }
  }),
])

// A command that failed is already put off, so the ones after it still run. Without a store nothing can.
const deliverOne = (domain: ReflectedDomain) =>
  Store.deliver(domain).pipe(
    Effect.catchIf(
      (failure) => !Schema.is(Store.Unavailable)(failure),
      (failure) => Effect.as(report({ work: 'a delivery', cause: failure }), 'PutOff' as const),
    ),
  )

/**
 * Runs every command that is due now.
 *
 * @internal
 */
export const deliverDue = (domain: ReflectedDomain | undefined) =>
  domain === undefined
    ? Effect.void
    : Effect.asVoid(Effect.repeat(deliverOne(domain), { while: (done) => done !== 'Idle' }))

// What stops by a bug or an outage is reported and starts again, each time a little later.
const startsAgain = Schedule.min([Schedule.exponential('1 second'), Schedule.spaced('1 minute')])

const kept = <E, R>(work: string, running: Effect.Effect<void, E, R>) =>
  running.pipe(
    Effect.sandbox,
    Effect.tapError((cause) => report({ work, cause })),
    Effect.retry(startsAgain),
    Effect.forkScoped,
  )

/** @internal */
export function background<R>(assembled: Assembled): Layer.Layer<never, never, R>
/**
 * Everything of a program that runs without being asked, for as long as the layer lives.
 *
 * @internal
 */
export function background({ domain, running }: Assembled) {
  return Layer.effectDiscard(Effect.gen(function*() {
    const layer = Layer.succeedContext(yield* Effect.context<never>())
    for (const [name, { input, machine }] of Object.entries(running)) {
      yield* kept(`"${name}"`, bridge.runMachine(machine, { input, signals: Stream.empty, layer }))
    }
    if (domain !== undefined) {
      yield* kept('delivering', Effect.repeat(deliverDue(domain), Schedule.spaced('1 second')))
    }
  }))
}

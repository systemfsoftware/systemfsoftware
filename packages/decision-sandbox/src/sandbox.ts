import * as Clock from 'effect/Clock'
import * as Duration from 'effect/Duration'
import * as Effect from 'effect/Effect'
import * as Function from 'effect/Function'
import { getQuickJS, shouldInterruptAfterDeadline } from 'quickjs-emscripten'
import type {
  DisposableResult,
  ExecutePendingJobsResult,
  QuickJSContext,
  QuickJSHandle,
  QuickJSRuntime,
} from 'quickjs-emscripten'
import { PRELUDE } from './prelude.js'
import { SandboxError } from './sandbox-error.schema.js'

type Opaque<A = unknown> = A

export interface SandboxRunOptions {
  readonly runGlobal: string
  readonly timeoutMillis: number
}

export interface SandboxRunResult {
  readonly loadMillis: number
  readonly runMillis: number
  readonly value: Opaque
}

interface OpenContext {
  readonly ctx: QuickJSContext
  readonly runtime: QuickJSRuntime
  readonly deadline: number
}

interface SettleBox {
  done: boolean
  spins: number
  idle: number
}

const PUMP_LIMIT = 200_000

const fail = (detail: string): SandboxError => new SandboxError({ detail })

const toOpaque = (value: Opaque): Opaque => value

const isRecord = (value: Opaque): value is { readonly [key: string]: Opaque } =>
  typeof value === 'object' && value !== null

const messageText = (record: { readonly [key: string]: Opaque }): string =>
  typeof record['message'] === 'string' ? record['message'] : 'a thrown value'

const stackText = (record: { readonly [key: string]: Opaque }): string =>
  typeof record['stack'] === 'string' ? `\n${record['stack']}` : ''

const recordText = (value: Opaque): string =>
  isRecord(value) ? `${messageText(value)}${stackText(value)}` : 'a thrown value'

const dumpedText = (value: Opaque): string => typeof value === 'string' ? value : recordText(value)

const unwrap = <R>(
  ctx: QuickJSContext,
  result: DisposableResult<R, QuickJSHandle>,
  label: string,
): Effect.Effect<R, SandboxError> =>
  Effect.try({
    try: () => ctx.unwrapResult<R>(result),
    catch: (error) => fail(`${label}: ${dumpedText(error)}`),
  })

const markOk = (box: SettleBox, _value: Opaque): void => {
  box.done = true
}

const markFail = (box: SettleBox, _reason: Opaque): void => {
  box.done = true
}

const late = (box: SettleBox, now: number, deadline: number): boolean => box.spins > PUMP_LIMIT || now > deadline

// A run that reaches its deadline has one of two causes, and they have different consequences: the program is
// waiting on a promise nothing will settle (the queue empties between pumps), or its microtask queue never drains.
const deadlineDetail = (box: SettleBox): string =>
  box.idle > 0
    ? 'the run exceeded its deadline while a promise stayed pending and the job queue was empty'
    : 'the run exceeded its deadline while its job queue never drained'

const deadlineError = (box: SettleBox, isLate: boolean): Effect.Effect<void, SandboxError> =>
  isLate ? Effect.fail(fail(deadlineDetail(box))) : Effect.void

const overdue = (box: SettleBox, deadline: number): Effect.Effect<void, SandboxError> =>
  Effect.flatMap(Clock.currentTimeMillis, (now) => deadlineError(box, late(box, now, deadline)))

const isIdle = (jobs: ExecutePendingJobsResult): boolean => jobs.error === undefined && jobs.value === 0

const idleOf = (jobs: ExecutePendingJobsResult): number => isIdle(jobs) ? 1 : 0

const countJobs = (jobs: ExecutePendingJobsResult, box: SettleBox): void => {
  box.idle += idleOf(jobs)
}

const pumpBody = (
  ctx: QuickJSContext,
  runtime: QuickJSRuntime,
  box: SettleBox,
  deadline: number,
): Effect.Effect<void, SandboxError> =>
  Effect.gen(function*() {
    yield* overdue(box, deadline)
    const jobs: ExecutePendingJobsResult = runtime.executePendingJobs(1000)
    countJobs(jobs, box)
    yield* unwrap<number>(ctx, jobs, 'a pending job failed')
    yield* Effect.sleep(Duration.millis(1))
    box.spins += 1
  })

const pumpUntil = (
  ctx: QuickJSContext,
  runtime: QuickJSRuntime,
  box: SettleBox,
  deadline: number,
): Effect.Effect<void, SandboxError> =>
  Effect.whileLoop({
    while: () => box.done === false,
    body: () => pumpBody(ctx, runtime, box, deadline),
    step: () => undefined,
  })

const resultValue = (
  ctx: QuickJSContext,
  result: DisposableResult<QuickJSHandle, QuickJSHandle>,
): Effect.Effect<Opaque, SandboxError> =>
  Effect.map(unwrap<QuickJSHandle>(ctx, result, 'the promise failed'), (handle) => {
    const value = toOpaque(ctx.dump(handle))
    handle.dispose()
    return value
  })

const settledResult = (
  ctx: QuickJSContext,
  promise: Promise<DisposableResult<QuickJSHandle, QuickJSHandle>>,
): Effect.Effect<Opaque, SandboxError> =>
  Effect.catchDefect(
    Effect.promise(() => promise),
    (defect) => Effect.fail(fail(`the promise failed: ${dumpedText(defect)}`)),
  ).pipe(Effect.flatMap((result) => resultValue(ctx, result)))

const settle = (
  ctx: QuickJSContext,
  runtime: QuickJSRuntime,
  handle: QuickJSHandle,
  deadline: number,
): Effect.Effect<Opaque, SandboxError> =>
  Effect.gen(function*() {
    const promise = ctx.resolvePromise(handle)
    const box: SettleBox = { done: false, spins: 0, idle: 0 }
    promise.then((value) => markOk(box, value), (reason: Opaque) => markFail(box, reason))
    yield* pumpUntil(ctx, runtime, box, deadline)
    return yield* settledResult(ctx, promise)
  }).pipe(Effect.ensuring(Effect.sync(() => handle.dispose())))

const quickJS = (): Effect.Effect<Awaited<ReturnType<typeof getQuickJS>>, SandboxError> =>
  Effect.catchDefect(
    Effect.promise(() => getQuickJS()),
    (defect) => Effect.fail(fail(`QuickJS did not start: ${dumpedText(defect)}`)),
  )

const openContext = (timeoutMillis: number): Effect.Effect<OpenContext, SandboxError> =>
  Effect.gen(function*() {
    const now = yield* Clock.currentTimeMillis
    const QuickJS = yield* quickJS()
    const runtime = QuickJS.newRuntime()
    runtime.setInterruptHandler(shouldInterruptAfterDeadline(now + timeoutMillis))
    return { ctx: runtime.newContext(), runtime, deadline: now + timeoutMillis }
  })

const prepare = (ctx: QuickJSContext): Effect.Effect<void, SandboxError> =>
  Effect.map(unwrap<QuickJSHandle>(ctx, ctx.evalCode(PRELUDE), 'the prelude failed'), (handle) => {
    handle.dispose()
  })

const callRunGlobal = (
  ctx: QuickJSContext,
  runtime: QuickJSRuntime,
  deadline: number,
  runGlobal: string,
): Effect.Effect<Opaque, SandboxError> =>
  Effect.gen(function*() {
    const run = ctx.getProp(ctx.global, runGlobal)
    if (ctx.typeof(run) !== 'function') {
      run.dispose()
      return yield* fail(`the run global ${runGlobal} is not a function; set it in the entry`)
    }
    const called = ctx.callFunction(run, ctx.undefined)
    run.dispose()
    const handle = yield* unwrap<QuickJSHandle>(ctx, called, `${runGlobal} failed`)
    return yield* settle(ctx, runtime, handle, deadline)
  })

const program = (
  ctx: QuickJSContext,
  runtime: QuickJSRuntime,
  code: string,
  deadline: number,
  options: SandboxRunOptions,
): Effect.Effect<SandboxRunResult, SandboxError> =>
  Effect.gen(function*() {
    yield* prepare(ctx)
    const loadStarted = yield* Clock.currentTimeMillis
    const loaded = yield* unwrap<QuickJSHandle>(
      ctx,
      ctx.evalCode(code, 'decision-sandbox-bundle.mjs', { type: 'module' }),
      'the bundle failed to load',
    )
    yield* settle(ctx, runtime, loaded, deadline)
    const loadMillis = (yield* Clock.currentTimeMillis) - loadStarted
    const runStarted = yield* Clock.currentTimeMillis
    const value = yield* callRunGlobal(ctx, runtime, deadline, options.runGlobal)
    return { loadMillis, runMillis: (yield* Clock.currentTimeMillis) - runStarted, value }
  })

// QuickJS 0.31 aborts at JS_FreeRuntime on a runtime that ran many promise-heavy programs (its GC object list is
// non-empty at teardown). Disposing the context frees the run's JSValues; the runtime and its compiled modules stay
// with the process, so a run's teardown cannot abort it.
const disposeAll = (ctx: QuickJSContext, _runtime: QuickJSRuntime): void => {
  ctx.dispose()
}

const runBundleImpl = (
  code: string,
  options: SandboxRunOptions,
): Effect.Effect<SandboxRunResult, SandboxError> =>
  Effect.flatMap(
    openContext(options.timeoutMillis),
    ({ ctx, runtime, deadline }) =>
      Effect.ensuring(program(ctx, runtime, code, deadline, options), Effect.sync(() => disposeAll(ctx, runtime))),
  )

export const runBundle: {
  (code: string, options: SandboxRunOptions): Effect.Effect<SandboxRunResult, SandboxError>
  (options: SandboxRunOptions): (code: string) => Effect.Effect<SandboxRunResult, SandboxError>
} = Function.dual(2, runBundleImpl)

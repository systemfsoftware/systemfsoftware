/**
 * The kernel instance (KTD2): it supplies Effect's `Scheduler`, wraps the fiber
 * resume methods, and observes `Ref` and `Deferred` field access. The hooks are
 * acquired for the lifetime of one run and restored when the run releases them:
 * the patched wrappers close over their kernel, a fiber's `currentDispatcher`
 * carries that kernel's dispatcher, and a module-private slot on the patched
 * fiber prototype marks the one active run for the concurrency guard. No
 * module-level mutable state survives a release.
 *
 * The hooks read Effect runtime internals, which the plan allows only inside this
 * package (R17). They are verified against `effect` 4.0.0 and fail loudly when a
 * field or method moves in a later 4.x release.
 */
import { Clock, Context, Deferred, Effect, Match, Ref, Scheduler } from 'effect'

import { makeRunClocks } from './clocks.js'
import type { RunClocks } from './clocks.js'
import type { AnyFiber } from './deadlock.js'
import type { Escape } from './escapeRecorder.js'

/** A value read from code this package does not own, narrowed by predicates. */
type Field<A = unknown> = A

/** An index into the kernel's pending task list: the schedule's unit of choice. */
/** @internal */
export type Decision = number

/** What the schedule can pick at one step, handed to a `choose` callback. */
/** @internal */
export interface ChoiceOption {
  readonly fiberId: number | undefined
  /** The zero-preemption choice (Effect's dispatcher order). */
  readonly isDefault: boolean
  /** A Promise or microtask resume, queued between steps (R36). */
  readonly external: boolean
  /** The continuation of a fiber the kernel sliced. */
  readonly forced: boolean
}

/** @internal */
export interface Choice {
  /** Zero-based index of this step among the explored decisions. */
  readonly index: number
  readonly options: ReadonlyArray<ChoiceOption>
}

/** @internal */
export interface StepRecord {
  /** One-based step index. */
  readonly step: number
  readonly choice: Decision
  readonly options: number
  /** What the zero-preemption schedule would have picked at this step. */
  readonly fallback: Decision
  readonly deviation: boolean
  readonly forced: boolean
  readonly external: boolean
  /** The fiber that ran, as Effect numbered it. */
  readonly fiberId: number | undefined
  /**
   * The step touched state another fiber can observe — a `Ref` or `Deferred`
   * field, another fiber's task, or more than one scheduled task — so reordering
   * it can change the outcome. Seam for preemption-bounded search (pruning).
   */
  readonly visible: boolean
  readonly boundary: BoundaryKind | undefined
  readonly activeBlocked: boolean
  readonly runnableFibers: ReadonlyArray<number | undefined>
}

/** @internal */
export type BoundaryKind = 'auto-yield' | 'explicit-yield'

/** @internal */
export interface BoundaryRecord {
  readonly step: number
  readonly kind: BoundaryKind
  readonly activeFiber: number | undefined
  readonly runnableFibers: ReadonlyArray<number | undefined>
  readonly chosenFiber: number | undefined
  readonly preempted: boolean
}

/** @internal */
export interface TraceSnapshot {
  readonly boundary: BoundaryKind | undefined
  readonly runnable: ReadonlyArray<number | undefined>
}

/** @internal */
export interface TraceDivergence {
  readonly atStep: number
  readonly expected: TraceSnapshot | undefined
  readonly actual: TraceSnapshot | undefined
}

/** @internal */
export interface Task {
  readonly owner: AnyFiber | undefined
  readonly run: () => void
  readonly external: boolean
  readonly forced: boolean
  readonly step: number
}

/** @internal */
export interface StepInput {
  readonly choice: Decision
  readonly options: number
  readonly fallback: Decision
}

/** Which fiber an interruption names (R5). */
/** @internal */
export type FiberTarget = 'root' | 'lastRan' | number

/**
 * `paused` is everywhere program code is not running inside a controlled step —
 * between steps, and while the loop drains microtasks. `step` is the controlled
 * execution of one task.
 */
/** @internal */
export type Phase = 'paused' | 'step'

type MethodFunction = (this: AnyFiber, ...args: ReadonlyArray<Field>) => Field

const CURRENT_FIBER = '~effect/Fiber/currentFiber'

// The fiber methods the kernel wraps: `evaluate` intercepts resumes that would
// otherwise run inline outside every decision; the other three observe a fiber
// reaching into another fiber's task.
const FIBER_METHODS = ['addObserver', 'interruptUnsafe', 'pollUnsafe', 'evaluate', 'yieldNow'] as const

const REF_FIELDS = ['ref'] as const
const DEFERRED_FIELDS = ['effect', 'resumes'] as const

const isFiberLike = (candidate: Field): candidate is AnyFiber => typeof candidate === 'object'
const isHostObject = (candidate: Field): candidate is object => typeof candidate === 'object'
const isMethod = (candidate: Field): candidate is MethodFunction => typeof candidate === 'function'

const fieldOf = (target: object, key: string | symbol): Field => Reflect.get(target, key)

const methodOf = (target: object, name: string): MethodFunction | undefined => {
  const candidate: Field = fieldOf(target, name)
  return isMethod(candidate) ? candidate : undefined
}

const dispatcherOf = (fiber: AnyFiber): Field => fieldOf(fiber, 'currentDispatcher')

const protoOf = (value: object): object => {
  const proto: Field = Object.getPrototypeOf(value)
  return isHostObject(proto) ? proto : Object.prototype
}

// ---------------------------------------------------------------------------
// The one-live-run mark
// ---------------------------------------------------------------------------

// A module-private slot on the patched fiber prototype names the kernel whose
// run is live: acquisition claims it, release clears it, and the concurrency
// guard reads it. The symbol never leaves this module, so the slot is
// unnameable from consumer code. No module-level mutable state lives here — the
// slot travels on the fiber prototype itself.
const ACTIVE_RUN = Symbol('~effect-sim-kernel/activeRun')

const isKernel = (candidate: object): candidate is Kernel => 'pending' in candidate && 'release' in candidate

/** @internal */
export const FIBER_PROTOTYPE: object = protoOf(Effect.runFork(Effect.void))

const heldRun = (): Field => fieldOf(FIBER_PROTOTYPE, ACTIVE_RUN)

const isLiveKernel = (candidate: Field): candidate is Kernel => isHostObject(candidate) && isKernel(candidate)

/** @internal */
export const currentKernel = (): Kernel | undefined => {
  const candidate: Field = heldRun()
  return isLiveKernel(candidate) ? candidate : undefined
}

/** @internal */
export const isRunLive = (): boolean => isHostObject(heldRun())

/** @internal */
export const claimRun = (kernel: Kernel): void => {
  Reflect.set(FIBER_PROTOTYPE, ACTIVE_RUN, kernel)
}

/** @internal */
export const releaseRun = (): void => {
  Reflect.set(FIBER_PROTOTYPE, ACTIVE_RUN, undefined)
}

/**
 * Whether the live run is inside a synchronous step. A library that samples a
 * run from outside can tell work the run caused from work an outside fiber did
 * between steps. `false` when no run is live.
 */
/** @internal */
export const isStepping = (): boolean => currentKernel()?.phase === 'step'

/**
 * From here on, the schedule may deviate from Effect's order (R15). Under
 * `explore: 'body'`, every decision before it stays on Effect's order.
 */
/** @internal */
export const beginExploration: Effect.Effect<void> = Effect.sync(() => {
  const kernel = currentKernel()
  if (kernel !== undefined) kernel.beginExploration()
})

// ---------------------------------------------------------------------------
// Hook acquisition and release
// ---------------------------------------------------------------------------

const captureDescriptor = (proto: object, field: string): PropertyDescriptor | undefined => {
  const descriptor: Field = Reflect.getOwnPropertyDescriptor(proto, field)
  return isHostObject(descriptor) ? descriptor : undefined
}

const descriptorEntryOf = (
  proto: object,
  field: string,
): readonly [string, PropertyDescriptor] | undefined => {
  const descriptor = captureDescriptor(proto, field)
  return descriptor === undefined ? undefined : [field, descriptor]
}

const captureDescriptors = (
  proto: object,
  fields: ReadonlyArray<string>,
): ReadonlyArray<readonly [string, PropertyDescriptor]> =>
  fields
    .map((field) => descriptorEntryOf(proto, field))
    .filter((entry): entry is readonly [string, PropertyDescriptor] => entry !== undefined)

const slotOf = (field: string): symbol => Symbol.for(`~effect-sim-kernel/field/${field}`)

const passThroughField = (proto: object, field: string): void => {
  const slot = slotOf(field)
  Reflect.defineProperty(proto, field, {
    configurable: true,
    get(this: Record<symbol, Field>): Field {
      return this[slot]
    },
    set(this: Record<symbol, Field>, value: Field): void {
      this[slot] = value
    },
  })
}

const restoreField = (
  proto: object,
  field: string,
  captured: ReadonlyArray<readonly [string, PropertyDescriptor]>,
): void => {
  const original = captured.find((entry) => entry[0] === field)
  if (original === undefined) passThroughField(proto, field)
  else Reflect.defineProperty(proto, original[0], original[1])
}

const restoreFields = (
  proto: object,
  fields: ReadonlyArray<string>,
  captured: ReadonlyArray<readonly [string, PropertyDescriptor]>,
): void => {
  for (const field of fields) restoreField(proto, field, captured)
}

const patchMethod = (
  proto: object,
  entry: readonly [string, MethodFunction],
  kernel: Kernel,
): void => {
  Reflect.defineProperty(proto, entry[0], {
    configurable: true,
    value: function(this: AnyFiber, ...args: ReadonlyArray<Field>): Field {
      return dispatchFiberCall(this, entry[0], entry[1], args, kernel)
    },
    writable: true,
  })
}

const patchMethods = (
  proto: object,
  originals: ReadonlyArray<readonly [string, MethodFunction]>,
  kernel: Kernel,
): void => {
  for (const entry of originals) patchMethod(proto, entry, kernel)
}

const restoreMethod = (proto: object, entry: readonly [string, MethodFunction]): void => {
  Reflect.defineProperty(proto, entry[0], { configurable: true, value: entry[1], writable: true })
}

const restoreMethods = (
  proto: object,
  originals: ReadonlyArray<readonly [string, MethodFunction]>,
): void => {
  for (const entry of originals) restoreMethod(proto, entry)
}

const missingMethod = (name: string): never => {
  throw new Error(`effect-sim-kernel: FiberImpl.${name} is missing on the pinned Effect version`)
}

const originalMethodOf = (proto: object, name: string): MethodFunction => {
  const original = methodOf(proto, name)
  return original === undefined ? missingMethod(name) : original
}

const originalOf = (
  proto: object,
  name: string,
): readonly [string, MethodFunction] => [name, originalMethodOf(proto, name)]

const originalMethodsOf = (proto: object): ReadonlyArray<readonly [string, MethodFunction]> =>
  FIBER_METHODS.map((name) => originalOf(proto, name))

const interceptField = (proto: object, field: string, guard: (target: object) => void): void => {
  const slot = slotOf(field)
  Reflect.defineProperty(proto, field, {
    configurable: true,
    get(this: Record<symbol, Field>): Field {
      guard(this)
      return this[slot]
    },
    set(this: Record<symbol, Field>, value: Field): void {
      guard(this)
      this[slot] = value
    },
  })
}

const interceptFields = (
  proto: object,
  fields: ReadonlyArray<string>,
  guard: (target: object) => void,
): void => {
  for (const field of fields) interceptField(proto, field, guard)
}

const DEFAULT_VALUE = '~effect/Context/defaultValue'
const FIBER_CACHE = '_fiberCache'

const emptyContextRoot = (): object => {
  const root: Field = Reflect.get(Context.empty(), 'cacheRoot')
  if (!isHostObject(root)) {
    throw new Error('effect-sim-kernel: Context no longer has a cache root on the pinned Effect version')
  }
  return root
}

const setAsideFiberCache = (root: object): PropertyDescriptor | undefined => {
  const captured = captureDescriptor(root, FIBER_CACHE)
  Reflect.deleteProperty(root, FIBER_CACHE)
  return captured
}

const restoreFiberCache = (root: object, captured: PropertyDescriptor | undefined): void => {
  if (captured === undefined) Reflect.deleteProperty(root, FIBER_CACHE)
  else Reflect.defineProperty(root, FIBER_CACHE, captured)
}

const cachedDefaultOf = <A>(reference: Context.Reference<A>): PropertyDescriptor => {
  Context.getOption(Context.empty(), reference)
  const descriptor = captureDescriptor(reference, DEFAULT_VALUE)
  if (descriptor === undefined) {
    throw new Error('effect-sim-kernel: Context no longer caches reference defaults on the pinned Effect version')
  }
  return descriptor
}

const pinDefault = <A>(reference: Context.Reference<A>, value: A): void => {
  Reflect.defineProperty(reference, DEFAULT_VALUE, { configurable: true, writable: true, value })
}

const restoreDefault = <A>(reference: Context.Reference<A>, captured: PropertyDescriptor): void => {
  Reflect.defineProperty(reference, DEFAULT_VALUE, captured)
}

// Effect 4.2.1's fiber cache looks up SchedulerKey in the context directly and
// falls back to the module's cached MixedScheduler, bypassing the reference
// default that `pinDefault` replaces. Patch that cached instance too so nested
// runtimes share the kernel's scheduler.
const restoreOwn = (target: object, field: string, captured: PropertyDescriptor | undefined): void => {
  if (captured === undefined) Reflect.deleteProperty(target, field)
  else Reflect.defineProperty(target, field, captured)
}

const pinDefaultScheduler = (
  defaultScheduler: Scheduler.Scheduler,
  pinned: Scheduler.Scheduler,
): () => void => {
  const capturedExecutionMode = captureDescriptor(defaultScheduler, 'executionMode')
  const capturedShouldYield = captureDescriptor(defaultScheduler, 'shouldYield')
  const capturedMakeDispatcher = captureDescriptor(defaultScheduler, 'makeDispatcher')
  Reflect.defineProperty(defaultScheduler, 'executionMode', {
    configurable: true,
    enumerable: true,
    writable: true,
    value: pinned.executionMode,
  })
  Reflect.defineProperty(defaultScheduler, 'shouldYield', {
    configurable: true,
    value: (fiber: AnyFiber): boolean => pinned.shouldYield(fiber),
    writable: true,
  })
  Reflect.defineProperty(defaultScheduler, 'makeDispatcher', {
    configurable: true,
    value: (): Scheduler.SchedulerDispatcher => pinned.makeDispatcher(),
    writable: true,
  })
  return () => {
    restoreOwn(defaultScheduler, 'executionMode', capturedExecutionMode)
    restoreOwn(defaultScheduler, 'shouldYield', capturedShouldYield)
    restoreOwn(defaultScheduler, 'makeDispatcher', capturedMakeDispatcher)
  }
}

const succeedContinuation = (symbol: PropertyKey): Field => {
  const continuation: Record<PropertyKey, MethodFunction> = {}
  Reflect.set(continuation, symbol, (value: Field): Field => Effect.succeed(value))
  return continuation
}

const pushForkContinuation = (stack: Array<Field>, cont: Field, symbol: PropertyKey): Field => {
  stack.push(cont)
  return succeedContinuation(symbol)
}

const restoreForkOnStack = (stack: Field, cont: Field, symbol: PropertyKey): Field => {
  if (!Array.isArray(stack)) return cont
  return pushForkContinuation(stack, cont, symbol)
}

const restoreForkContinuation = (fiber: AnyFiber, symbol: PropertyKey, originalGetCont: MethodFunction): Field => {
  const cont: Field = Reflect.apply(originalGetCont, fiber, [symbol])
  if (cont === undefined) return cont
  return restoreForkOnStack(Reflect.get(fiber, '_stack'), cont, symbol)
}

const hasForkYieldArgs = (args: ReadonlyArray<Field>): boolean => args.length >= 4

const markForkParent = (parent: AnyFiber | undefined, fiber: AnyFiber, kernel: Kernel): void => {
  if (parent !== undefined) markDifferentParent(parent, fiber, kernel)
}

const markDifferentParent = (parent: AnyFiber, fiber: AnyFiber, kernel: Kernel): void => {
  if (parent !== fiber) kernel.noteForkStart(parent)
}

const markForkStart = (fiber: AnyFiber, kernel: Kernel, args: ReadonlyArray<Field>): void => {
  if (hasForkYieldArgs(args)) markForkParent(currentFiber(), fiber, kernel)
}

const boundaryKindOf = (args: ReadonlyArray<Field>): BoundaryKind => args[2] === true ? 'auto-yield' : 'explicit-yield'

/**
 * Claims the hooks for one run: the fiber methods and the `Ref` and `Deferred`
 * fields are patched with closures over this kernel, and the live run is
 * marked. The returned restore undoes both and runs exactly once, at release.
 */
const acquireHooks = (kernel: Kernel): () => void => {
  if (isRunLive()) {
    throw new Error('effect-sim-kernel: a kernel run is already active — one kernel owns the global hooks at a time')
  }
  const fiberProto = FIBER_PROTOTYPE
  const originals = originalMethodsOf(fiberProto)
  const originalGetCont = originalMethodOf(fiberProto, 'getCont')
  const refProto = protoOf(Ref.makeUnsafe(0))
  const deferredProto = protoOf(Deferred.makeUnsafe())
  const capturedRef = captureDescriptors(refProto, REF_FIELDS)
  const capturedDeferred = captureDescriptors(deferredProto, DEFERRED_FIELDS)
  const capturedScheduler = cachedDefaultOf(Scheduler.Scheduler)
  const capturedClock = cachedDefaultOf(Clock.Clock)
  const defaultScheduler = Context.get(Context.empty(), Scheduler.Scheduler)
  const emptyRoot = emptyContextRoot()
  const guard = (target: object): void => {
    if (kernel.running) kernel.observeShared(target)
  }
  claimRun(kernel)
  patchMethods(fiberProto, originals, kernel)
  // Effect 4.1.4's forkChild evaluated a separate `succeed` primitive after
  // WithFiber, giving the parent one more scheduler checkpoint before its
  // continuation. Effect 4.2.1's WithFiberSucceed calls the continuation
  // directly; route that first continuation through one `succeed` primitive so
  // the parent keeps the same operation slices and step schedule.
  Reflect.defineProperty(fiberProto, 'getCont', {
    configurable: true,
    value: function(this: AnyFiber, symbol: PropertyKey): Field {
      if (kernel.consumeForkStart(this)) return restoreForkContinuation(this, symbol, originalGetCont)
      return Reflect.apply(originalGetCont, this, [symbol])
    },
    writable: true,
  })
  interceptFields(refProto, REF_FIELDS, guard)
  interceptFields(deferredProto, DEFERRED_FIELDS, guard)
  pinDefault(Scheduler.Scheduler, kernel.scheduler)
  pinDefault(Clock.Clock, kernel.clocks.clock)
  const restoreDefaultScheduler = pinDefaultScheduler(defaultScheduler, kernel.scheduler)
  const capturedFiberCache = setAsideFiberCache(emptyRoot)
  return () => {
    releaseRun()
    restoreMethods(fiberProto, originals)
    restoreMethod(fiberProto, ['getCont', originalGetCont])
    restoreFields(refProto, REF_FIELDS, capturedRef)
    restoreFields(deferredProto, DEFERRED_FIELDS, capturedDeferred)
    restoreDefault(Scheduler.Scheduler, capturedScheduler)
    restoreDefault(Clock.Clock, capturedClock)
    restoreDefaultScheduler()
    restoreFiberCache(emptyRoot, capturedFiberCache)
  }
}

// ---------------------------------------------------------------------------
// Dispatch through the instance
// ---------------------------------------------------------------------------

const currentFiber = (): AnyFiber | undefined => {
  const current: Field = Reflect.get(globalThis, CURRENT_FIBER)
  return isFiberLike(current) ? current : undefined
}

const applyOriginal = (
  original: MethodFunction,
  fiber: AnyFiber,
  args: ReadonlyArray<Field>,
): Field => Reflect.apply(original, fiber, args)

const isOtherFiber = (running: AnyFiber | undefined, fiber: AnyFiber): boolean =>
  running !== undefined && running !== fiber

const noteOtherFiberWork = (fiber: AnyFiber, kernel: Kernel): void => {
  // A fiber reaching into another fiber's task is shared work.
  if (isOtherFiber(currentFiber(), fiber)) {
    kernel.observeShared(fiber)
    kernel.observeGlobalWork()
  }
}

const dispatchObserved = (
  fiber: AnyFiber,
  kernel: Kernel,
  original: MethodFunction,
  args: ReadonlyArray<Field>,
): Field => {
  noteOtherFiberWork(fiber, kernel)
  return applyOriginal(original, fiber, args)
}

/**
 * The fibers whose original `evaluate` is on the stack right now. Effect 4.0.1
 * restores a fiber's async context by calling `evaluate` again from inside its
 * own evaluation (`FiberImpl.evaluate` re-enters through
 * `AsyncResource.runInAsyncScope`), so one resume arrives as two nested calls.
 * The nested call is that first resume continuing, not a new one: running the
 * original inline keeps a resume one kernel step, as it was under 4.0.0, where
 * queueing the nested call would spend an extra step on every slice. Only the
 * outermost call marks the fiber; a nested call returns before marking, so the
 * slot never outlives the evaluation it names.
 */
const evaluating = new WeakSet<AnyFiber>()

const withEvaluation = <A>(fiber: AnyFiber, run: () => A): A => {
  evaluating.add(fiber)
  try {
    return run()
  } finally {
    evaluating.delete(fiber)
  }
}

const isEvaluating = (fiber: AnyFiber): boolean => evaluating.has(fiber)

const isResumableBy = (fiber: AnyFiber, kernel: Kernel): boolean =>
  fiber.pollUnsafe() === undefined && dispatcherOf(fiber) === kernel.dispatcher

const isResumingRun = (fiber: AnyFiber, kernel: Kernel): boolean => kernel.running && isResumableBy(fiber, kernel)

const resumeExternallyThrough = (
  fiber: AnyFiber,
  kernel: Kernel,
  original: MethodFunction,
  args: ReadonlyArray<Field>,
): undefined => {
  // A Promise or microtask resuming a kernel fiber while no step is running
  // would execute it inline, outside every decision: queue it as a kernel task
  // so it becomes the next step's scheduling choice (R36). The root fiber's
  // first slice runs before `start` claims the run, so it stays inline, the way
  // Effect itself would run it.
  kernel.resumeExternally(fiber, () => {
    withEvaluation(fiber, () => applyOriginal(original, fiber, args))
  })
  return undefined
}

/**
 * A fiber's first evaluation inside a step is a start, not a resume: Effect runs
 * it on the caller's stack (`startImmediately`, `runFork`), and a child that
 * finishes there never joins its parent's children. Queuing it would let the
 * parent exit first and interrupt a child Effect had already finished.
 */
const startsInStep = (fiber: AnyFiber, kernel: Kernel): boolean =>
  kernel.firstEvaluation(fiber) && kernel.phase === 'step'

const queuedOrObserved = (
  fiber: AnyFiber,
  kernel: Kernel,
  original: MethodFunction,
  args: ReadonlyArray<Field>,
): Field => {
  if (isResumingRun(fiber, kernel)) return resumeExternallyThrough(fiber, kernel, original, args)
  return withEvaluation(fiber, () => dispatchObserved(fiber, kernel, original, args))
}

const dispatchOutermost = (
  fiber: AnyFiber,
  kernel: Kernel,
  original: MethodFunction,
  args: ReadonlyArray<Field>,
): Field => {
  if (startsInStep(fiber, kernel)) {
    return withEvaluation(fiber, () => dispatchObserved(fiber, kernel, original, args))
  }
  return queuedOrObserved(fiber, kernel, original, args)
}

// Effect 4.1.4's scheduler resumes an automatic yield by calling `evaluate` from
// its own scheduled task, flagged by `_autoYielded` (internal/effect.ts yieldNow).
// That call continues the slice the yield ended, so it runs inline rather than
// being queued as a new external resume.
const isAutomaticResume = (fiber: AnyFiber): boolean => Reflect.get(fiber, '_autoYielded') === true

const dispatchResumption = (
  fiber: AnyFiber,
  kernel: Kernel,
  original: MethodFunction,
  args: ReadonlyArray<Field>,
): Field =>
  isAutomaticResume(fiber)
    ? withEvaluation(fiber, () => dispatchObserved(fiber, kernel, original, args))
    : dispatchOutermost(fiber, kernel, original, args)

const dispatchEvaluate = (
  fiber: AnyFiber,
  kernel: Kernel,
  original: MethodFunction,
  args: ReadonlyArray<Field>,
): Field =>
  isEvaluating(fiber)
    ? dispatchObserved(fiber, kernel, original, args)
    : dispatchResumption(fiber, kernel, original, args)

const interruptAgain = (fiber: AnyFiber, args: ReadonlyArray<Field>) => (): void => {
  Reflect.apply(Reflect.get(fiber, 'interruptUnsafe'), fiber, args)
}

const dispatchInterrupt = (
  fiber: AnyFiber,
  kernel: Kernel,
  original: MethodFunction,
  args: ReadonlyArray<Field>,
): Field => {
  // Effect resumes a fiber inline, up to its next suspension, so another
  // fiber's interrupt only ever meets that later state. The kernel queues the
  // resumed run as a step instead: an interrupt arriving before that step runs
  // is applied right after it, against the state the run leaves behind, and
  // never as a second run of the same fiber.
  if (kernel.afterQueuedResume(fiber, interruptAgain(fiber, args))) return undefined
  return dispatchObserved(fiber, kernel, original, args)
}

const dispatchYieldNow = (
  fiber: AnyFiber,
  kernel: Kernel,
  original: MethodFunction,
  args: ReadonlyArray<Field>,
): Field => {
  // Effect 4.2.1 starts a forked child by calling its `yieldNow` with the parent
  // dispatcher as a fourth argument, replacing the separate `succeed` effect
  // that 4.1.4 evaluated. Remember the parent so `getCont` can restore that
  // step before the parent's continuation runs inline.
  markForkStart(fiber, kernel, args)
  kernel.noteYieldBoundary(boundaryKindOf(args), fiber)
  return dispatchObserved(fiber, kernel, original, args)
}
const dispatchFiberCall = (
  fiber: AnyFiber,
  method: string,
  original: MethodFunction,
  args: ReadonlyArray<Field>,
  kernel: Kernel,
): Field =>
  Match.value(method).pipe(
    Match.when('evaluate', () => dispatchEvaluate(fiber, kernel, original, args)),
    Match.when('yieldNow', () => dispatchYieldNow(fiber, kernel, original, args)),
    Match.when('interruptUnsafe', () => dispatchInterrupt(fiber, kernel, original, args)),
    Match.orElse(() => dispatchObserved(fiber, kernel, original, args)),
  )

// ---------------------------------------------------------------------------
// The kernel
// ---------------------------------------------------------------------------

/** @internal */
export interface Kernel {
  readonly pending: ReadonlyArray<Task>
  readonly fibers: ReadonlySet<AnyFiber>
  readonly steps: ReadonlyArray<StepRecord>
  readonly boundaries: ReadonlyArray<BoundaryRecord>
  /** The first trace mismatch against `expectTrace`, once one is seen. */
  readonly traceDivergence: TraceDivergence | undefined
  /** The decisions the schedule explored, in order (R4's replayable path). */
  readonly decisions: ReadonlyArray<Decision>
  readonly escapes: Array<Escape>
  readonly scheduler: Scheduler.Scheduler
  readonly dispatcher: Scheduler.SchedulerDispatcher
  readonly phase: Phase
  /** When false, decisions stay on Effect's order until `beginExploration` (R15). */
  readonly exploring: boolean
  /** The clocks this run owns: the virtual root clock and its test clocks (R2, R37). */
  readonly clocks: RunClocks
  /** The root fiber once `start` claimed the run; undefined before it. */
  readonly root: AnyFiber | undefined
  /** Whether `start` has claimed the run; gates wrapper interception. */
  readonly running: boolean
  /** Marks the run as claimed and remembers the root fiber. */
  start(root: AnyFiber): void
  release(): void
  /** From here on, the schedule may deviate from Effect's order (R15). */
  beginExploration(): void
  /** What Effect's own dispatcher would run next. */
  effectDefault(): Decision
  step(input: StepInput): void
  resumeExternally(fiber: AnyFiber, run: () => void): void
  /** Notes that `fiber` just took a `yieldNow` of the given kind, ending its slice. */
  noteYieldBoundary(kind: BoundaryKind, fiber: AnyFiber): void
  /** Notes the parent whose Effect 4.2.1 `forkChild` inlines the success step. */
  noteForkStart(parent: AnyFiber): void
  /** True once for that parent, when Effect asks for its continuation. */
  consumeForkStart(fiber: AnyFiber): boolean
  /** True the first time `fiber` is evaluated in this run, false after. */
  firstEvaluation(fiber: AnyFiber): boolean
  /** Runs `after` right after `fiber`'s queued resume; false when none is queued. */
  afterQueuedResume(fiber: AnyFiber, after: () => void): boolean
  observeShared(target: object): void
  observeGlobalWork(): void
  /** Records a primitive the run reached without observing it (pruning seam). */
  unobserved(name: string): void
  /** Tells the kernel `holder` holds `scope`; a second holder makes its finalizers unobserved. */
  holdScope(scope: object, holder: Field): void
  /** Drains the recorded names; each run's records are read once. */
  takeUnobserved(): ReadonlyArray<string>
  resolveTarget(target: FiberTarget): AnyFiber | undefined
  /** Interrupts one fiber (R5). Its finalizers run as later steps. */
  interrupt(fiber: AnyFiber): void
}

/** @internal */
export interface MakeKernelOptions {
  /** When false, decisions stay on Effect's order until `beginExploration`. */
  readonly exploring: boolean
  readonly expectTrace?: ReadonlyArray<TraceSnapshot> | undefined
}

/** @internal */
export const makeKernel = (options: MakeKernelOptions): Kernel => {
  const pending: Array<Task> = []
  const fibers = new Set<AnyFiber>()
  const evaluated = new WeakSet<AnyFiber>()
  const forkedParents = new WeakSet<AnyFiber>()
  const steps: Array<StepRecord> = []
  const boundaries: Array<BoundaryRecord> = []
  const decisions: Array<Decision> = []
  const escapes: Array<Escape> = []
  const touches = new Set<object>()
  const unobservedNames = new Set<string>()
  const scopeHolders = new WeakMap<object, Field>()
  const clocks = makeRunClocks()
  /**
   * The limit starts at one operation so every adjacent primitive is separated
   * by a step; after the kernel itself slices a fiber, its next slice gets two,
   * because resuming from a yield spends runtime operations on bookkeeping.
   */
  const limit = new WeakMap<AnyFiber, number>()
  const yieldedByUs = new WeakSet<AnyFiber>()

  let phase: Phase = 'paused'
  let exploring = options.exploring
  let stepCount = 0
  let scheduledInStep = 0
  let globalWorkThisStep = false
  let ranInTask: AnyFiber | undefined = undefined
  let lastRan: AnyFiber | undefined = undefined
  let forcing: AnyFiber | undefined = undefined
  let root: AnyFiber | undefined = undefined
  let running = false
  let restoreHooks: (() => void) | undefined = undefined
  let yieldBoundary: BoundaryKind | undefined = undefined
  let yieldBoundaryFiber: AnyFiber | undefined = undefined
  let boundaryForStep: BoundaryKind | undefined = undefined
  let boundaryActiveForStep: AnyFiber | undefined = undefined
  let runnableAtDecision: ReadonlyArray<number | undefined> = []
  let traceDivergence: TraceDivergence | undefined = undefined
  const appearanceOrder = new Map<number, number>()
  let appearances = 0

  const taskAt = (index: Decision): Task | undefined => pending[index]
  const stepOn = (task: Task | undefined): number => (task === undefined ? -1 : task.step)
  const stepAt = (index: Decision): number => stepOn(taskAt(index))
  const isForcedTask = (task: Task | undefined): boolean => task !== undefined && task.forced
  const laterThan = (best: Decision, index: Decision): boolean => stepAt(index) > stepAt(best)

  const keepsBest = (best: Decision, index: Decision, task: Task | undefined): boolean =>
    !isForcedTask(task) || !laterThan(best, index)

  const laterForced = (best: Decision, index: Decision, task: Task | undefined): Decision => {
    if (keepsBest(best, index, task)) return best
    return index
  }

  const latestForcedIndex = (): Decision => {
    let best = -1
    for (const [index, task] of pending.entries()) best = laterForced(best, index, task)
    return best
  }

  const isExternalTask = (task: Task): boolean => task.external

  const firstExternalIndex = (): Decision => {
    const found = pending.findIndex(isExternalTask)
    return found >= 0 ? found : 0
  }

  /**
   * What Effect's own dispatcher would run next: the continuation the kernel
   * sliced in the latest step goes first (Effect keeps running a fiber until it
   * yields, so that continuation is what Effect would have kept running); then a
   * fiber woken by a Promise or microtask, which runs in the microtask
   * checkpoint ahead of the next dispatcher batch; then the oldest task.
   */
  const effectDefault = (): Decision => {
    const forced = latestForcedIndex()
    return forced >= 0 ? forced : firstExternalIndex()
  }

  const seedLimit = (fiber: AnyFiber): void => {
    limit.set(fiber, yieldedByUs.has(fiber) ? 2 : 1)
    yieldedByUs.delete(fiber)
  }

  const seededLimit = (fiber: AnyFiber): number | undefined => {
    if (fiber.currentOpCount !== 1) return limit.get(fiber)
    seedLimit(fiber)
    return limit.get(fiber)
  }

  const opLimitOf = (fiber: AnyFiber): number => seededLimit(fiber) ?? 1

  const opLimitExceeded = (fiber: AnyFiber): boolean => fiber.currentOpCount > opLimitOf(fiber)

  const firstHolderOf = (scope: object, holder: Field): Field => {
    if (scopeHolders.has(scope)) return scopeHolders.get(scope)
    scopeHolders.set(scope, holder)
    return holder
  }

  const heldByAnother = (scope: object, holder: Field): boolean => firstHolderOf(scope, holder) !== holder

  const noteFirstRan = (fiber: AnyFiber): void => {
    if (ranInTask === undefined) ranInTask = fiber
  }

  const noteYieldedByUs = (fiber: AnyFiber): void => {
    yieldedByUs.add(fiber)
    forcing = fiber
  }

  /**
   * A fiber evaluated inside another fiber's slice (`startImmediately`, a nested
   * runtime) runs on its parent's stack: a slice would hand control straight
   * back to the parent, which Effect never does within its op budget, so such a
   * fiber yields only where Effect's own scheduler would.
   */
  const runsNested = (fiber: AnyFiber): boolean => ranInTask !== fiber

  const effectWouldYield = (fiber: AnyFiber): boolean => fiber.currentOpCount >= fiber.cache.maxOpsBeforeYield

  const slicedByUs = (fiber: AnyFiber): boolean => {
    if (!opLimitExceeded(fiber)) return false
    noteYieldedByUs(fiber)
    return true
  }

  const shouldYield = (fiber: AnyFiber): boolean => {
    fibers.add(fiber)
    noteFirstRan(fiber)
    return runsNested(fiber) ? effectWouldYield(fiber) : slicedByUs(fiber)
  }

  const isForcing = (owner: AnyFiber | undefined): boolean => owner !== undefined && owner === forcing

  const scheduleTask = (task: () => void, _priority: number): void => {
    const owner = currentFiber()
    const forced = isForcing(owner)
    if (forced) forcing = undefined
    pending.push({ owner, run: task, external: false, forced, step: stepCount })
    scheduledInStep++
  }

  const dispatcher: Scheduler.SchedulerDispatcher = {
    scheduleTask,
    flush: (): void => {},
  }

  const scheduler: Scheduler.Scheduler = {
    executionMode: 'sync',
    shouldYield,
    makeDispatcher: () => dispatcher,
  }

  const beginStep = (): void => {
    stepCount++
    ranInTask = undefined
    scheduledInStep = 0
    globalWorkThisStep = false
    touches.clear()
    phase = 'step'
  }

  const endStep = (): void => {
    phase = 'paused'
  }

  const clearBoundary = (): void => {
    boundaryForStep = undefined
    boundaryActiveForStep = undefined
  }

  const captureBoundary = (): void => {
    if (yieldBoundary === undefined) return
    boundaryForStep = yieldBoundary
    boundaryActiveForStep = yieldBoundaryFiber
    yieldBoundary = undefined
    yieldBoundaryFiber = undefined
  }

  const runnableIds = (tasks: ReadonlyArray<Task>): ReadonlyArray<number | undefined> =>
    tasks.map((task) => task.owner?.id)

  const ownerPending = (fiber: AnyFiber | undefined): boolean =>
    fiber !== undefined && pending.some((task) => task.owner === fiber)

  const sameRunnable = (
    left: ReadonlyArray<number | undefined>,
    right: ReadonlyArray<number | undefined>,
  ): boolean => left.length === right.length && left.every((id, index) => id === right[index])

  const ranOn = (task: Task): AnyFiber | undefined => ranInTask ?? task.owner

  const runTask = (task: Task): AnyFiber | undefined => {
    beginStep()
    try {
      task.run()
    } finally {
      endStep()
    }
    return ranOn(task)
  }

  const touchesFiber = (ran: AnyFiber | undefined): boolean => ran !== undefined && touches.has(ran)

  const extraScheduling = (): boolean => scheduledInStep > 1 || globalWorkThisStep

  const sharedWork = (ran: AnyFiber | undefined): boolean => extraScheduling() || touchesFiber(ran)

  const isVisible = (task: Task, ran: AnyFiber | undefined): boolean =>
    [task.external, sharedWork(ran), touches.size > 0].some(Boolean)

  const expectedAt = (step: number): TraceSnapshot | undefined => options.expectTrace?.[step - 1]

  const knownAppearance = (id: number): number | undefined => appearanceOrder.get(id)

  const noteAppearance = (id: number): number => {
    appearances += 1
    appearanceOrder.set(id, appearances)
    return appearances
  }

  const appearanceOf = (id: number | undefined): number | undefined => {
    if (id === undefined) return undefined
    return appearanceFor(id)
  }

  const appearanceFor = (id: number): number => knownAppearance(id) ?? noteAppearance(id)

  const normalizedRunnable = (): ReadonlyArray<number | undefined> => runnableAtDecision.map(appearanceOf)

  const divergedAlready = (): boolean => traceDivergence !== undefined

  const runnableMatches = (
    expected: TraceSnapshot,
    actual: TraceSnapshot,
  ): boolean => sameRunnable(expected.runnable, actual.runnable)

  const traceMatches = (expected: TraceSnapshot, actual: TraceSnapshot): boolean =>
    [expected.boundary === actual.boundary, runnableMatches(expected, actual)].every(Boolean)

  const snapshotOf = (record: StepRecord): TraceSnapshot => ({
    boundary: record.boundary,
    runnable: record.runnableFibers,
  })

  const traceMismatch =
    (record: StepRecord) => (expected: TraceSnapshot) => (actual: TraceSnapshot): TraceDivergence | undefined =>
      [traceMatches(expected, actual)].every(Boolean) ? undefined : { atStep: record.step, expected, actual }

  const mismatchAt = (record: StepRecord): TraceDivergence | undefined => {
    const expected = expectedAt(record.step)
    if (expected === undefined) return extraStepDivergence(record)
    return traceMismatch(record)(expected)(snapshotOf(record))
  }

  const extraStepDivergence = (record: StepRecord): TraceDivergence => ({
    atStep: record.step,
    expected: undefined,
    actual: snapshotOf(record),
  })

  const tracing = (): boolean => options.expectTrace !== undefined

  const checkTrace = (record: StepRecord): void => {
    if ([divergedAlready(), !tracing()].some(Boolean)) return
    traceDivergence = mismatchAt(record)
  }

  const stepRecord = (
    input: StepInput,
    task: Task,
    ran: AnyFiber | undefined,
    boundary: BoundaryKind | undefined,
    activeBlocked: boolean,
    runnable: ReadonlyArray<number | undefined>,
  ): StepRecord => ({
    step: stepCount,
    choice: input.choice,
    options: input.options,
    fallback: input.fallback,
    deviation: input.choice !== input.fallback,
    forced: task.forced,
    external: task.external,
    fiberId: ran?.id,
    visible: isVisible(task, ran),
    boundary,
    activeBlocked,
    runnableFibers: runnable,
  })

  const boundaryPreempted = (chosenId: number | undefined, activeId: number | undefined): boolean =>
    [chosenId !== activeId, runnableAtDecision.includes(activeId)].every(Boolean)

  const ranId = (ran: AnyFiber | undefined): number | undefined => ran?.id

  const boundaryActiveId = (): number | undefined => boundaryActiveForStep?.id

  const boundaryRecordFor = (kind: BoundaryKind, ran: AnyFiber | undefined): BoundaryRecord => ({
    step: stepCount,
    kind,
    activeFiber: boundaryActiveId(),
    runnableFibers: runnableAtDecision,
    chosenFiber: ranId(ran),
    preempted: boundaryPreempted(ranId(ran), boundaryActiveId()),
  })

  const recordBoundary = (ran: AnyFiber | undefined): void => {
    const kind = boundaryForStep
    if (kind === undefined) return
    boundaries.push(boundaryRecordFor(kind, ran))
  }

  const hasLastRan = (): boolean => lastRan !== undefined

  const previousBlocked = (): boolean => hasLastRan() && !ownerPending(lastRan)

  const recordDecision = (input: StepInput): void => {
    if (exploring) decisions.push(input.choice)
  }

  const recordStep = (input: StepInput, task: Task, ran: AnyFiber | undefined): void => {
    const runnable = normalizedRunnable()
    const record = stepRecord(input, task, ran, boundaryForStep, previousBlocked(), runnable)
    checkTrace(record)
    recordBoundary(ran)
    lastRan = ran
    steps.push(record)
    recordDecision(input)
  }

  const queuedResumeOf = (fiber: AnyFiber) => (task: Task): boolean => task.external && task.owner === fiber

  const afterQueuedResume = (fiber: AnyFiber, after: () => void): boolean => {
    const index = pending.findIndex(queuedResumeOf(fiber))
    const task = pending[index]
    if (task === undefined) return false
    pending[index] = {
      ...task,
      run: () => {
        task.run()
        after()
      },
    }
    return true
  }

  const takeTask = (choice: Decision): Task | undefined => {
    const task = taskAt(choice)
    if (task === undefined) return undefined
    pending.splice(choice, 1)
    return task
  }

  const step = (input: StepInput): void => {
    clearBoundary()
    captureBoundary()
    runnableAtDecision = runnableIds(pending)
    const task = takeTask(input.choice)
    if (task === undefined) {
      throw new Error(`effect-sim-kernel: no task to run at decision ${input.choice}`)
    }
    const ran = runTask(task)
    recordStep(input, task, ran)
  }

  const sharesId = (id: number) => (candidate: AnyFiber): boolean => candidate.id === id

  const fiberWithId = (id: number): AnyFiber | undefined => [...fibers].find(sharesId(id))

  const namedTarget = (target: 'lastRan' | number): AnyFiber | undefined =>
    target === 'lastRan' ? lastRan : fiberWithId(target)

  const targetFiber = (target: FiberTarget): AnyFiber | undefined => target === 'root' ? root : namedTarget(target)

  const isUnfinished = (fiber: AnyFiber | undefined): boolean => fiber !== undefined && fiber.pollUnsafe() === undefined

  const unfinished = (fiber: AnyFiber | undefined): AnyFiber | undefined => isUnfinished(fiber) ? fiber : undefined

  const release = (): void => {
    running = false
    if (restoreHooks !== undefined) restoreHooks()
    restoreHooks = undefined
  }

  const kernel: Kernel = {
    pending,
    fibers,
    steps,
    boundaries,
    decisions,
    escapes,
    scheduler,
    dispatcher,
    clocks,
    get phase(): Phase {
      return phase
    },
    get exploring(): boolean {
      return exploring
    },
    get root(): AnyFiber | undefined {
      return root
    },
    get running(): boolean {
      return running
    },
    get traceDivergence(): TraceDivergence | undefined {
      return traceDivergence
    },
    start: (started: AnyFiber): void => {
      root = started
      running = true
    },
    release,
    beginExploration: (): void => {
      exploring = true
    },
    effectDefault,
    step,
    resumeExternally: (fiber: AnyFiber, run: () => void): void => {
      pending.push({ owner: fiber, run, external: true, forced: false, step: stepCount })
      scheduledInStep++
    },
    noteYieldBoundary: (kind: BoundaryKind, fiber: AnyFiber): void => {
      if (phase !== 'step') return
      yieldBoundary = kind
      yieldBoundaryFiber = fiber
    },
    noteForkStart: (parent: AnyFiber): void => {
      forkedParents.add(parent)
    },
    consumeForkStart: (fiber: AnyFiber): boolean => forkedParents.delete(fiber),
    firstEvaluation: (fiber: AnyFiber): boolean => {
      if (evaluated.has(fiber)) return false
      evaluated.add(fiber)
      return true
    },
    afterQueuedResume,
    observeShared: (target: object): void => {
      if (phase === 'step') touches.add(target)
    },
    observeGlobalWork: (): void => {
      if (phase === 'step') globalWorkThisStep = true
    },
    unobserved: (name: string): void => {
      unobservedNames.add(name)
    },
    holdScope: (scope: object, holder: Field): void => {
      if (heldByAnother(scope, holder)) unobservedNames.add('Scope finalizer')
    },
    takeUnobserved: (): ReadonlyArray<string> => {
      const found = [...unobservedNames].sort()
      unobservedNames.clear()
      return found
    },
    resolveTarget: (target: FiberTarget): AnyFiber | undefined => unfinished(targetFiber(target)),
    interrupt: (fiber: AnyFiber): void => {
      methodOf(fiber, 'interruptUnsafe')?.call(fiber)
    },
  }
  restoreHooks = acquireHooks(kernel)
  return kernel
}

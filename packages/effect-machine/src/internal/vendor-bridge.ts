import { Equal, type Schema } from 'effect'
import { createDurable } from '../../../../repos/xstate/packages/core/src/durable/index.ts'
import { createAsyncLogic, setup, type Snapshot, types } from '../../../../repos/xstate/packages/core/src/index.ts'

/** @internal */
export interface Work {
  readonly port: string
  readonly input: Schema.Json
}

/** @internal */
export interface Pending extends Work {
  readonly key: string
}

/** @internal */
export interface EncodedStep {
  readonly done: boolean
  readonly value: Schema.Json
  readonly work: ReadonlyArray<Work>
}

/** @internal */
export type Position = {
  readonly revision: number
  readonly pending: ReadonlyArray<Pending>
  readonly done: boolean
  readonly value: Schema.Json
}

/** @internal */
export interface EngineSnapshot<Persisted = unknown> {
  readonly snapshot: Persisted
  readonly nextTransitionIndex: number
}

/** @internal */
export interface Turn {
  readonly position: Position
  readonly snapshot: EngineSnapshot
  /** Starts the work this turn added and stops the work it dropped. */
  readonly start: () => Promise<void>
  /** Moves to the next step. `answered` is the key of the work whose answer led here. */
  readonly advance: (step: EncodedStep, answered: string | undefined) => Turn
}

/** @internal */
export interface EngineOptions<Fact> {
  readonly version: number
  readonly instance: string
  readonly perform: (work: Pending, signal: AbortSignal) => Promise<Fact>
  readonly onAnswer: (key: string, fact: Fact) => void
  readonly onDefect: (defect: Schema.Defect['Type']) => void
}

interface Settled<Output> {
  readonly type: string
  readonly actorId: string
  readonly output: Output
  readonly error: Schema.Defect['Type']
}

const isSettled = <Output>(event: { readonly type: string }): event is Settled<Output> =>
  event.type === 'xstate.done.actor' || event.type === 'xstate.error.actor'

const isSnapshot = (value: unknown): value is Snapshot<Schema.Json> =>
  typeof value === 'object' && value !== null && 'status' in value && 'context' in value

/** Work that is already running and is asked for again keeps its key, so it is not started twice. */
const positionAfter = (
  instance: string,
  revision: number,
  running: ReadonlyArray<Pending>,
  { done, value, work }: EncodedStep,
): Position => {
  const reusable = [...running]
  const pending = work.map((wanted, index): Pending => {
    const kept = reusable.findIndex(({ port, input }) => port === wanted.port && Equal.equals(input, wanted.input))
    return reusable.splice(kept, kept < 0 ? 0 : 1)[0] ?? { ...wanted, key: `${instance}/${revision}/${index}` }
  })
  return { revision, pending, done, value }
}

/**
 * Runs a machine's work as XState child actors. A turn is computed first and started separately, which leaves room to
 * save it in between. A turn read back from a save starts its unfinished work again.
 *
 * @internal
 */
export const createEngine = <Fact>({ version, instance, perform, onAnswer, onDefect }: EngineOptions<Fact>) => {
  const worker = createAsyncLogic({
    run: ({ input, signal }: { readonly input: Pending; readonly signal: AbortSignal }) => perform(input, signal),
  })
  const machine = setup({
    actors: { worker },
    schemas: {
      input: types<Position>(),
      context: types<Position>(),
      events: { STEP: types<{ readonly step: EncodedStep; readonly answered: string | undefined }>() },
    },
  }).createMachine({
    id: 'machine',
    version: String(version),
    context: ({ input }) => input,
    initial: 'waiting',
    entry: ({ context }, enq) => {
      for (const work of context.pending) enq.spawn('worker', { id: work.key, input: work })
    },
    states: {
      waiting: {
        on: {
          STEP: ({ context, event, children }, enq) => {
            const running = context.pending.filter((work) => work.key !== event.answered)
            const next = positionAfter(instance, context.revision + 1, running, event.step)
            for (const work of context.pending) if (!next.pending.includes(work)) enq.stop(children[work.key])
            for (const work of next.pending) {
              if (!context.pending.includes(work)) enq.spawn('worker', { id: work.key, input: work })
            }
            return next.done ? { target: 'finished', context: next } : { context: next }
          },
        },
      },
      finished: { type: 'final' },
    },
  })
  const durable = createDurable(machine, {
    executionId: instance,
    executeAction: () => {},
    waitForEvent: () => {
      throw new TypeError('steps reach the engine through advance')
    },
    enqueueRootEvent: (_source, event) => {
      if (!isSettled<Fact>(event)) return
      if (event.type === 'xstate.done.actor') onAnswer(event.actorId, event.output)
      else onDefect(event.error)
    },
  }, { captureRootEvents: false })

  const turn = ([current, effects]: ReturnType<typeof durable.restore>): Turn => {
    const { snapshot, nextTransitionIndex } = durable.checkpoint(current)
    return {
      position: current.context,
      snapshot: { snapshot, nextTransitionIndex },
      start: () => durable.executeEffects(effects),
      advance: (step, answered) => turn(durable.transition(current, { type: 'STEP', step, answered })),
    }
  }
  return {
    begin: (first: EncodedStep): Turn => turn(durable.initialTransition(positionAfter(instance, 1, [], first))),
    resume: ({ snapshot, nextTransitionIndex }: EngineSnapshot): Turn => {
      if (!isSnapshot(snapshot)) throw new TypeError('the saved step holds no snapshot')
      return turn(durable.restore({ snapshot, nextTransitionIndex, inbox: [] }))
    },
  }
}

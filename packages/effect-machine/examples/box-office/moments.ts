import { Clock, Effect } from 'effect'
import { Shop } from './shop.ts'
import { type Behaviour, type Build, Stage } from './stage.ts'

type Services = Shop | Stage
type Worker = Effect.Success<ReturnType<Stage['Service']['startWorker']>>

/** A moment that can lose money, and how to reach it with one order. */
interface Moment {
  readonly name: string
  readonly plan: ReadonlyArray<Behaviour>
  /** How long the seat is held, in milliseconds. */
  readonly hold: number
  /** The save at which the first worker stops, for a kill at that exact point. */
  readonly halt?: string
  /** Brings the order to the moment. Answers whether the records confirm it. */
  readonly reach: (first: Worker) => Effect.Effect<boolean, never, Services>
  /** The version of the worker that takes over. */
  readonly next: number
}

const ORDER = 'a'
const LONG = 60_000
const HOLD = 800
const silent: Behaviour = { kind: 'charge', how: 'silent', wait: 0 }
const late: Behaviour = { kind: 'charge', how: 'late', wait: 900 }

const isTaken = Effect.flatMap(Stage, ({ charges }) => Effect.map(charges, (taken) => taken.length > 0))
const moneyTaken = Effect.flatMap(
  Stage,
  (stage) =>
    Effect.flatMap(
      Effect.context<Stage>(),
      (context) => stage.until(Effect.provideContext(isTaken, context), '20 seconds'),
    ),
)
const isInFlight = Effect.flatMap(Stage, ({ inFlight }) => Effect.map(inFlight, (orders) => orders.includes(ORDER)))
const isAtStep = (revision: number) =>
  Effect.flatMap(Shop, ({ steps }) => Effect.map(steps, (all) => all.some((step) => step.revision === revision)))
const hasTicket = Effect.flatMap(Shop, ({ tickets }) => Effect.map(tickets, (all) => all.length > 0))

const every = (checks: ReadonlyArray<Effect.Effect<boolean, never, Services>>) =>
  Effect.map(Effect.all(checks), (all) => all.every((so) => so))
const not = Effect.map((so: boolean) => !so)

export const MOMENTS: ReadonlyArray<Moment> = [
  {
    name: 'killed after the first step was saved and before the charge was sent',
    plan: [],
    hold: LONG,
    halt: 'after save 1',
    reach: ({ halted, kill }) =>
      Effect.gen(function*() {
        const { requests } = yield* Stage
        const reached = yield* every([halted, isAtStep(1), Effect.map(requests, (sent) => sent.length === 0)])
        yield* kill
        return reached
      }),
    next: 1,
  },
  {
    name: 'killed after the money was taken and before the answer was saved',
    plan: [silent],
    hold: LONG,
    reach: ({ kill }) =>
      Effect.gen(function*() {
        const reached = yield* every([moneyTaken, isInFlight, isAtStep(1)])
        yield* kill
        return reached
      }),
    next: 1,
  },
  {
    name: 'killed between the charge and the ticket',
    plan: [],
    hold: LONG,
    halt: 'after save 2',
    reach: ({ halted, kill }) =>
      Effect.gen(function*() {
        const reached = yield* every([halted, isTaken, isAtStep(2), not(hasTicket)])
        yield* kill
        return reached
      }),
    next: 1,
  },
  {
    name: 'cancelled between the charge and the ticket, while no worker was running',
    plan: [],
    hold: LONG,
    halt: 'after save 2',
    reach: ({ halted, kill }) =>
      Effect.gen(function*() {
        const { cancel } = yield* Shop
        const reached = yield* every([halted, isTaken, isAtStep(2), not(hasTicket)])
        yield* kill
        return reached && (yield* cancel(ORDER))
      }),
    next: 1,
  },
  {
    name: 'cancelled during a charge, and killed before the cancellation was saved',
    plan: [late],
    hold: LONG,
    halt: 'before save 2',
    reach: ({ halted, kill }) =>
      Effect.gen(function*() {
        const { cancel } = yield* Shop
        const reached = yield* every([moneyTaken, cancel(ORDER), halted, isInFlight, isAtStep(1)])
        yield* kill
        return reached
      }),
    next: 1,
  },
  {
    name: 'a new version was deployed during a charge',
    plan: [silent, silent, silent],
    hold: LONG,
    reach: ({ stop }) =>
      Effect.gen(function*() {
        const reached = yield* every([moneyTaken, isInFlight, isAtStep(1)])
        yield* stop
        return reached
      }),
    next: 2,
  },
  {
    name: 'the hold ran out during a charge',
    plan: [late],
    // The answer comes 900 ms after the money is taken, so a hold that ends 800 ms after the order always ends first.
    hold: HOLD,
    reach: () =>
      Effect.gen(function*() {
        const reached = yield* every([moneyTaken, isAtStep(1)])
        const taken = yield* Clock.currentTimeMillis
        const orders = yield* Effect.flatMap(Shop, (shop) => shop.orders)
        return reached && orders.every(({ holdEnds }) => taken < holdEnds)
      }),
    next: 1,
  },
  {
    name: 'the provider took the money and never answered',
    plan: [silent],
    hold: LONG,
    reach: () =>
      Effect.gen(function*() {
        const { requests, until } = yield* Stage
        return yield* every([
          moneyTaken,
          until(Effect.map(requests, (sent) => sent.length > 1), '20 seconds'),
        ])
      }),
    next: 1,
  },
  {
    name: 'two live workers ran the same order',
    plan: [silent, silent, late],
    hold: LONG,
    reach: ({ freeze, wake }) =>
      Effect.gen(function*() {
        const { startWorker, until } = yield* Stage
        const { runs } = yield* Shop
        const taken = yield* moneyTaken
        yield* freeze
        yield* startWorker({ version: 1 })
        const both = yield* until(
          Effect.map(runs, (all) => all.filter(({ ended }) => ended === null).length > 1),
          '20 seconds',
        )
        yield* wake
        return taken && both
      }),
    next: 1,
  },
]

/** Plays one moment in a sale of its own, and answers whether it was reached and what the records say in the end. */
export const play = ({ build, moment: { halt, hold, name, next, plan, reach } }: {
  readonly build: Build
  readonly moment: Moment
}) =>
  Effect.gen(function*() {
    const stage = yield* Stage
    const shop = yield* Shop
    const first = yield* stage.startWorker({ version: 1, ...(halt === undefined ? {} : { halt }) })
    yield* stage.plan(ORDER, plan)
    yield* stage.place({ id: ORDER, seat: 1, hold })
    const reached = yield* reach(first)
    yield* stage.startWorker({ version: next })
    const records = yield* stage.records
    return { name, reached, records, steps: yield* shop.steps }
  }).pipe(Effect.provide(Stage.layer(build)))

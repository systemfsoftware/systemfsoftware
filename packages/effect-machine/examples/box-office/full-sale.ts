import { Array as Arr, Effect, FiberSet, Random, Ref } from 'effect'
import { Shop } from './shop.ts'
import { type Behaviour, type Build, Stage } from './stage.ts'

const ORDERS = 220
/** Orders placed together, so that many charges are in flight when the new version arrives. */
const RUSH = 40
const KILLS = 6
/** Naps go on until this many orders were run by two live workers. */
const OVERLAPS = 25

const LATE: Behaviour = { kind: 'charge', how: 'late', wait: 700 }
const UNREACHABLE: Behaviour = { kind: 'charge', how: 'unreachable', wait: 0 }
const LOST_REFUND: Behaviour = { kind: 'refund', how: 'silent', wait: 0 }

/** What the provider does with each order's requests, in turn, and how long the seat is held when that matters. */
const PLANS: ReadonlyArray<{ readonly plan: ReadonlyArray<Behaviour>; readonly hold?: number }> = [
  { plan: [] },
  { plan: [LATE] },
  { plan: [{ kind: 'charge', how: 'silent', wait: 0 }] },
  { plan: [{ kind: 'charge', how: 'declined', wait: 0 }] },
  { plan: [UNREACHABLE, UNREACHABLE] },
  // The hold runs out before the late answer, so the money has to go back.
  { plan: [LATE, LOST_REFUND], hold: 300 },
  { plan: [LATE, LOST_REFUND], hold: 500 },
]

/** What the provider can do wrong, as its own records name it. */
const FAULTS = [
  { name: 'the charge was answered late', kind: 'charge', how: 'late' },
  { name: 'the charge was never answered', kind: 'charge', how: 'silent' },
  { name: 'the charge was declined', kind: 'charge', how: 'declined' },
  { name: 'the charge found nobody there', kind: 'charge', how: 'unreachable' },
  { name: 'the refund was never answered', kind: 'refund', how: 'silent' },
] as const

const NAMES = {
  killed: 'its worker was killed',
  twice: 'two live workers ran it',
  deployed: 'a deploy during its charge',
}

/** Sells to a crowd while workers are killed, one is frozen and woken, and a new version is deployed. */
export const fullSale = (build: Build) =>
  Effect.gen(function*() {
    const shop = yield* Shop
    const stage = yield* Stage
    const met = yield* Ref.make<ReadonlyArray<{ readonly fault: string; readonly order: string }>>([])
    const note = (fault: string, orders: ReadonlyArray<string>) =>
      Ref.update(met, (all) => [...all, ...orders.map((order) => ({ fault, order }))])

    /** Orders a worker is in the middle of: a step is saved and the buyer has not been told how it ended. */
    const heldBy = (pid: number) =>
      Effect.gen(function*() {
        const runs = yield* shop.runs
        const steps = yield* shop.steps
        const told = yield* shop.told
        return runs.filter((run) =>
          run.pid === pid && run.ended === null && steps.some(({ order }) => order === `sale/${run.order}`) &&
          !told.some(({ order }) => order === run.order)
        ).map(({ order }) => order)
      })

    const plans = yield* Random.shuffle(Arr.makeBy(ORDERS, (index) => PLANS[index % PLANS.length] ?? PLANS[0]))
    const cancelling = yield* Random.shuffle(Arr.makeBy(ORDERS, (index) => index % 3 === 0))

    const buy = (index: number) =>
      Effect.gen(function*() {
        const id = `o${index}`
        const planned = plans[index % ORDERS]
        const hold = planned?.hold ?? (yield* Random.nextIntBetween(400, 3000))
        const patience = yield* Random.nextIntBetween(0, 1500)
        yield* stage.plan(id, planned?.plan ?? [])
        // Some buyers want a seat that an earlier buyer had, and get it only if that order gave it back.
        yield* stage.place({ id, seat: index >= 100 && index % 10 === 0 ? index - 100 : index, hold })
        yield* stage.wait(patience)
        yield* Effect.when(shop.cancel(id), Effect.succeed(cancelling[index % ORDERS] === true))
      })

    /** Kills a worker while it is busy, and starts another in its place. */
    const replace = (worker: Ref.Ref<Effect.Success<ReturnType<typeof stage.startWorker>>>) =>
      Effect.gen(function*() {
        const busy = yield* Ref.get(worker)
        yield* stage.until(Effect.map(heldBy(busy.pid), (orders) => orders.length > 4), '10 seconds')
        const held = yield* heldBy(busy.pid)
        yield* busy.kill
        const died = (yield* shop.runs).filter(({ ended, pid }) => ended === null && pid === busy.pid)
        yield* note(NAMES.killed, held.filter((id) => died.some(({ order }) => order === id)))
        yield* Ref.set(worker, yield* stage.startWorker({ version: 1 }))
      })

    const left = yield* Effect.flatMap(stage.startWorker({ version: 1 }), Ref.make)
    const right = yield* Effect.flatMap(stage.startWorker({ version: 1 }), Ref.make)

    /** Notes which of a frozen worker's orders another worker has taken over. */
    const noteOverlap = (pid: number) =>
      Effect.gen(function*() {
        const held = yield* heldBy(pid)
        yield* stage.wait('2 seconds')
        const runs = yield* shop.runs
        const asleep = runs.filter((run) => run.ended === null && run.pid === pid && held.includes(run.order))
        yield* note(
          NAMES.twice,
          asleep.filter(({ n, order }) => runs.some((run) => run.order === order && run.n > n)).map(({ order }) =>
            order
          ),
        )
      })

    /** Freezes a worker until the others have taken its orders, and then wakes it to carry on with them. */
    const nap = (which: typeof left) =>
      Effect.gen(function*() {
        const { freeze, pid, wake } = yield* Ref.get(which)
        yield* stage.until(Effect.map(heldBy(pid), (orders) => orders.length > 3), '10 seconds')
        yield* Effect.acquireUseRelease(freeze, () => noteOverlap(pid), () => wake)
      })

    const calm = yield* Ref.make(false)
    const trouble = Effect.gen(function*() {
      yield* Effect.forEach(Arr.range(1, KILLS), (round) => replace(round % 2 === 0 ? left : right), { discard: true })
      yield* stage.until(
        Effect.andThen(nap(left), nap(right)).pipe(
          Effect.andThen(Ref.get(met)),
          Effect.map((all) => all.filter(({ fault }) => fault === NAMES.twice).length >= OVERLAPS),
        ),
        '1 minute',
      )
      yield* Ref.set(calm, true)
    })

    // Buyers keep arriving until the trouble is over, so that every fault meets a busy shop.
    const crowd = Effect.gen(function*() {
      const buyers = yield* FiberSet.make()
      const arrived = yield* Ref.make(0)
      yield* stage.until(
        Effect.gen(function*() {
          const index = yield* Ref.getAndUpdate(arrived, (count) => count + 1)
          yield* FiberSet.run(buyers, buy(index))
          yield* stage.wait('30 millis')
          return index >= ORDERS && (yield* Ref.get(calm))
        }),
        '3 minutes',
      )
      yield* FiberSet.awaitEmpty(buyers)
    }).pipe(Effect.scoped)
    yield* Effect.all([crowd, trouble], { concurrency: 'unbounded', discard: true })

    // A rush is waiting when the doors open, at a provider that is slow to answer, and the new version arrives meanwhile.
    yield* Effect.forEach([left, right], (which) => Effect.flatMap(Ref.get(which), ({ stop }) => stop))
    const rush = Arr.makeBy(RUSH, (index) => `rush${index}`)
    yield* Effect.forEach(rush, (id) => stage.plan(id, [{ kind: 'charge', how: 'late', wait: 900 }]))
    yield* Effect.forEach(rush, (id, index) => stage.place({ id, seat: -1 - index, hold: 60_000 }))
    const old = [yield* stage.startWorker({ version: 1 }), yield* stage.startWorker({ version: 1 })]
    yield* stage.until(
      Effect.map(stage.inFlight, (orders) => orders.filter((order) => rush.includes(order)).length >= 25),
      '10 seconds',
    )
    const steps = yield* shop.steps
    const paying = yield* stage.inFlight
    yield* Effect.forEach(old, ({ stop }) => stop, { concurrency: 'unbounded' })
    const cut = (yield* shop.runs).filter(({ ended, pid }) =>
      ended === 'interrupted' && old.some((worker) => worker.pid === pid)
    )
    yield* note(
      NAMES.deployed,
      paying.filter((id) => steps.some((step) => step.order === `sale/${id}`) && cut.some(({ order }) => order === id)),
    )
    yield* stage.startWorker({ version: 2 })
    yield* stage.startWorker({ version: 2 })

    const records = yield* stage.records
    const placed = records.orders.map(({ id }) => id)
    const requests = yield* stage.requests
    const all = [
      ...(yield* Ref.get(met)),
      ...FAULTS.flatMap(({ how, kind, name }) =>
        requests.filter((request) => request.how === how && request.kind === kind).map(({ order }) => ({
          fault: name,
          order,
        }))
      ),
    ]
    return {
      records,
      steps: yield* shop.steps,
      orders: placed.length,
      faults: [...FAULTS.map(({ name }) => name), ...Object.values(NAMES)].map((name) => ({
        name,
        orders: Arr.dedupe(all.filter(({ fault }) => fault === name).map(({ order }) => order))
          .filter((order) => placed.includes(order)).length,
      })),
    }
  }).pipe(Effect.provide(Stage.layer(build)))

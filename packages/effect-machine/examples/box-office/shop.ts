import { type Checkpoint, RevisionConflict, Store } from '@systemfsoftware/effect-machine'
import { and, asc, eq, inArray, isNull, lt, notInArray, or, sql } from 'drizzle-orm'
import { migrate } from 'drizzle-orm/effect-sqlite-node/migrator'
import { Array as Arr, Clock, Context, Effect, Layer, Schedule, Schema } from 'effect'
import type { Outcome } from './audit.ts'
import { open, pathOf } from './database.ts'
import { cancellations, notices, orders, runs, steps, tickets, told } from './shop-tables.ts'

/** Seats cost the same, so every charge and refund is for this much. */
export const PRICE = 50

/** A worker that has not renewed its claim for this long is taken for dead. */
export const LEASE = 1000

const POLL = Schedule.spaced('25 millis')

export const Issued = Schema.TaggedStruct('Issued', {})
export const TooLate = Schema.TaggedStruct('TooLate', {})

const fileIn = (folder: string) => ({ filename: `${folder}/shop.sqlite` })

/** Makes the shop's tables. */
export const openForBusiness = (folder: string) =>
  Effect.scoped(
    Effect.flatMap(
      open(fileIn(folder)),
      (db) => Effect.orDie(migrate(db, { migrationsFolder: pathOf('./shop-migrations') })),
    ),
  )

const make = (folder: string) =>
  Effect.map(open(fileIn(folder)), (db) => {
    const finished = db.select({ order: told.order }).from(told)

    /** The seat's orders that still hold it or have bought it. */
    const holding = (seat: number) =>
      and(
        eq(orders.seat, seat),
        or(
          notInArray(orders.id, finished),
          inArray(orders.id, db.select({ order: tickets.order }).from(tickets)),
        ),
      )

    return {
      /** Holds a seat for a new order. Answers false when the seat is held or sold. */
      place: (id: string, seat: number, holdEnds: number) =>
        Effect.orDie(db.transaction((tx) =>
          Effect.gen(function*() {
            if ((yield* tx.$count(orders, holding(seat))) > 0) return false
            yield* tx.insert(orders).values({ id, seat, holdEnds })
            return true
          })
        )),
      /** Records a cancellation. Answers false, and records nothing, when the ticket came first. */
      cancel: (order: string) =>
        Effect.orDie(db.transaction((tx) =>
          Effect.gen(function*() {
            if ((yield* tx.$count(tickets, eq(tickets.order, order))) > 0) return false
            yield* tx.insert(cancellations).values({ order })
            yield* tx.insert(notices).values({ order })
            return true
          })
        )),
      /** Waits for the notice of a cancellation and hands it over once, as a queue that forgets does. */
      nextNotice: (order: string) =>
        db.delete(notices).where(eq(notices.order, order)).returning().pipe(
          Effect.orDie,
          Effect.repeat({ until: Arr.isReadonlyArrayNonEmpty, schedule: POLL }),
        ),
      issue: (order: string) => Effect.orDie(db.insert(tickets).values({ order }).onConflictDoNothing()),
      // #region no ticket once a cancellation is recorded
      issueUnlessCancelled: (order: string) =>
        Effect.orDie(db.transaction((tx) =>
          Effect.gen(function*() {
            if ((yield* tx.$count(cancellations, eq(cancellations.order, order))) > 0) return TooLate.make({})
            yield* tx.insert(tickets).values({ order }).onConflictDoNothing()
            return Issued.make({})
          })
        )),
      // #endregion
      /** Writes down what a buyer was told, once for each different answer. */
      tell: (order: string, outcome: Outcome) =>
        Effect.orDie(db.transaction((tx) =>
          Effect.gen(function*() {
            const same = and(eq(told.order, order), eq(told.outcome, outcome))
            if ((yield* tx.$count(told, same)) === 0) yield* tx.insert(told).values({ order, outcome })
          })
        )),
      /** Takes orders that nobody holds and that have not ended. The first claim fixes the order's version. */
      claim: (pid: number, version: number, limit: number) =>
        Effect.flatMap(Clock.currentTimeMillis, (now) =>
          Effect.orDie(
            db.update(orders).set({
              claimedBy: pid,
              claimedUntil: now + LEASE,
              version: sql`coalesce(${orders.version}, ${version})`,
            }).where(inArray(
              orders.id,
              db.select({ id: orders.id }).from(orders)
                .where(and(lt(orders.claimedUntil, now), notInArray(orders.id, finished)))
                .orderBy(asc(orders.n)).limit(limit),
            )).returning({
              id: orders.id,
              holdEnds: orders.holdEnds,
              version: sql`${orders.version}`.mapWith(Number),
            }),
          )),
      renew: (pid: number) =>
        Effect.flatMap(Clock.currentTimeMillis, (now) =>
          Effect.orDie(db.update(orders).set({ claimedUntil: now + LEASE }).where(eq(orders.claimedBy, pid)))),
      /** Lets go of an order, so that any worker may take it once the lease has passed. */
      release: (pid: number, order: string) =>
        Effect.orDie(
          db.update(orders).set({ claimedBy: null }).where(and(eq(orders.claimedBy, pid), eq(orders.id, order))),
        ),
      runStarted: (order: string, pid: number, version: number) =>
        Effect.orDie(db.insert(runs).values({ order, pid, version })),
      runEnded: (order: string, pid: number, how: string) =>
        Effect.orDie(
          db.update(runs).set({ ended: how }).where(and(eq(runs.order, order), eq(runs.pid, pid), isNull(runs.ended))),
        ),
      /** Acts at a moment when no process is in the middle of a write. */
      betweenWrites: (act: () => void) =>
        Effect.orDie(db.transaction(() => Effect.sync(act))),
      runs: Effect.orDie(db.select().from(runs).orderBy(asc(runs.n))),
      steps: Effect.orDie(db.select({ order: steps.id, revision: steps.revision }).from(steps)),
      orders: Effect.orDie(db.select().from(orders).orderBy(asc(orders.n))),
      tickets: Effect.orDie(db.select().from(tickets)),
      cancellations: Effect.orDie(db.select().from(cancellations)),
      told: Effect.orDie(db.select().from(told).orderBy(asc(told.n))),
      waiting: Effect.orDie(db.$count(orders, notInArray(orders.id, finished))),
      load: (id: string) => Effect.map(Effect.orDie(db.select().from(steps).where(eq(steps.id, id))), Arr.head),
      save: ({ body, id, revision }: Checkpoint, expected: number) =>
        Effect.orDie(
          expected === 0
            ? db.insert(steps).values({ id, revision, body }).onConflictDoNothing().returning({ id: steps.id })
            : db.update(steps).set({ revision, body }).where(and(eq(steps.id, id), eq(steps.revision, expected)))
              .returning({ id: steps.id }),
        ).pipe(
          Effect.filterOrFail(Arr.isReadonlyArrayNonEmpty, () => RevisionConflict.make({ id, expected })),
        ),
    }
  })

/** Everything the shop writes down: seats, orders, cancellations, tickets, what buyers were told, and saved steps. */
export class Shop extends Context.Service<Shop, Effect.Success<ReturnType<typeof make>>>()(
  '@systemfsoftware/effect-machine/examples/box-office/shop',
) {
  static readonly layer = (folder: string) => Layer.effect(Shop, make(folder))
}

/** An order that a worker has claimed. */
export type Placed = Effect.Success<ReturnType<Shop['Service']['claim']>>[number]

export const shopStore = Layer.effect(
  Store,
  Effect.map(Shop, ({ load, save }) => ({ load, save: (step, expected) => Effect.asVoid(save(step, expected)) })),
)

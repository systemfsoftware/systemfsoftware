import { type Checkpoint, RevisionConflict, Store } from '@systemfsoftware/effect-machine'
import { Array as Arr, Clock, Context, Effect, Layer, Schedule, Schema } from 'effect'
import type { Outcome } from './audit.ts'
import { open } from './database.ts'

const TABLES = `
  create table if not exists orders (
    id text primary key, seat integer not null, hold_ends integer not null, version integer,
    claimed_by integer, claimed_until integer not null default 0
  ) strict;
  create table if not exists cancellations (order_id text primary key) strict;
  create table if not exists notices (order_id text primary key) strict;
  create trigger if not exists notify after insert on cancellations
    begin insert into notices values (new.order_id); end;
  create table if not exists tickets (order_id text primary key) strict;
  create table if not exists told (order_id text primary key, outcome text not null) strict;
  create table if not exists steps (id text primary key, revision integer not null, body text not null) strict;
  create table if not exists runs (
    n integer primary key, order_id text not null, pid integer not null, version integer not null, ended text
  ) strict;
`

/** Seats cost the same, so every charge and refund is for this much. */
export const PRICE = 50

/** A worker that has not renewed its claim for this long is taken for dead. */
export const LEASE = 1000

const POLL = Schedule.spaced('25 millis')

export const Issued = Schema.TaggedStruct('Issued', {})
export const TooLate = Schema.TaggedStruct('TooLate', {})
const IssueAnswer = Schema.Union([Issued, TooLate])

const Placed = Schema.Struct({ id: Schema.String, hold_ends: Schema.Finite, version: Schema.Finite })
const Count = Schema.Struct({ count: Schema.Finite })
const Named = Schema.Struct({ order: Schema.String })

export type Placed = typeof Placed.Type

/** A run of one order by one worker. `ended` stays null when the worker died during it. */
export const Run = Schema.Struct({
  n: Schema.Finite,
  order: Schema.String,
  pid: Schema.Finite,
  version: Schema.Finite,
  ended: Schema.NullOr(Schema.String),
})

export const Told = Schema.Struct({
  order: Schema.String,
  outcome: Schema.Literals(['Ticket', 'Declined', 'Expired', 'Cancelled']),
})

const make = (folder: string) =>
  Effect.map(open({ path: `${folder}/shop.sqlite`, tables: TABLES }), (db) => ({
    /** Holds a seat for a new order. Answers false when the seat is held or sold. */
    place: (id: string, seat: number, holdEnds: number) =>
      Effect.map(
        db.change(
          `insert into orders (id, seat, hold_ends) select ?1, ?2, ?3 where not exists (
             select 1 from orders where seat = ?2 and (id not in (select order_id from told) or id in (select order_id from tickets))
           )`,
          id,
          seat,
          holdEnds,
        ),
        (placed) => placed === 1,
      ),
    /** Records a cancellation. Answers false, and records nothing, when the ticket came first. */
    cancel: (order: string) =>
      Effect.map(
        db.change(
          'insert into cancellations select ?1 where not exists (select 1 from tickets where order_id = ?1)',
          order,
        ),
        (accepted) => accepted === 1,
      ),
    /** Waits for the notice of a cancellation and hands it over once, as a queue that forgets does. */
    nextNotice: (order: string) =>
      Effect.repeat(db.change('delete from notices where order_id = ?', order), {
        until: (taken) => taken === 1,
        schedule: POLL,
      }),
    // #region a cancellation is read again after a crash
    /** Waits until a cancellation is recorded. It stays recorded, so asking again answers again. */
    whenCancelled: (order: string) =>
      Effect.repeat(db.rows(Named, 'select order_id as "order" from cancellations where order_id = ?', order), {
        until: Arr.isReadonlyArrayNonEmpty,
        schedule: POLL,
      }),
    // #endregion
    issue: (order: string) => db.change('insert or ignore into tickets values (?)', order),
    // #region no ticket once a cancellation is recorded
    issueUnlessCancelled: (order: string) =>
      Effect.andThen(
        db.change(
          'insert or ignore into tickets select ?1 where not exists (select 1 from cancellations where order_id = ?1)',
          order,
        ),
        Effect.map(
          db.rows(
            IssueAnswer,
            "select iif(count(*) = 1, 'Issued', 'TooLate') as _tag from tickets where order_id = ?",
            order,
          ),
          ([answer]) => answer ?? TooLate.make({}),
        ),
      ),
    // #endregion
    tell: (order: string, outcome: Outcome) => db.change('insert or ignore into told values (?, ?)', order, outcome),
    /** Takes orders that nobody holds and that have not ended. The first claim fixes the order's version. */
    claim: (pid: number, version: number, limit: number) =>
      Effect.flatMap(Clock.currentTimeMillis, (now) =>
        db.rows(
          Placed,
          `update orders set claimed_by = ?1, claimed_until = ?2, version = coalesce(version, ?3) where id in (
             select id from orders where claimed_until < ?4 and id not in (select order_id from told) order by rowid limit ?5
           ) returning id, hold_ends, version`,
          pid,
          now + LEASE,
          version,
          now,
          limit,
        )),
    renew: (pid: number) =>
      Effect.flatMap(Clock.currentTimeMillis, (now) =>
        db.change('update orders set claimed_until = ? where claimed_by = ?', now + LEASE, pid)),
    /** Lets go of an order, so that any worker may take it once the lease has passed. */
    release: (pid: number, order: string) =>
      db.change('update orders set claimed_by = null where claimed_by = ? and id = ?', pid, order),
    runStarted: (order: string, pid: number, version: number) =>
      db.change('insert into runs (order_id, pid, version) values (?, ?, ?)', order, pid, version),
    runEnded: (order: string, pid: number, how: string) =>
      db.change('update runs set ended = ? where order_id = ? and pid = ? and ended is null', how, order, pid),
    betweenWrites: db.betweenWrites,
    runs: db.rows(Run, 'select n, order_id as "order", pid, version, ended from runs order by n'),
    steps: db.rows(
      Schema.Struct({ order: Schema.String, revision: Schema.Finite }),
      'select id as "order", revision from steps',
    ),
    orders: db.rows(
      Schema.Struct({ id: Schema.String, seat: Schema.Finite }),
      'select id, seat from orders order by rowid',
    ),
    tickets: db.rows(Named, 'select order_id as "order" from tickets'),
    cancellations: db.rows(Named, 'select order_id as "order" from cancellations'),
    told: db.rows(Told, 'select order_id as "order", outcome from told'),
    waiting: Effect.map(
      db.rows(Count, 'select count(*) as count from orders where id not in (select order_id from told)'),
      Arr.reduce(0, (total, { count }) =>
        total + count),
    ),
    load: (id: string) =>
      Effect.map(
        db.rows(
          Schema.Struct({ id: Schema.String, revision: Schema.Finite, body: Schema.String }),
          'select id, revision, body from steps where id = ?',
          id,
        ),
        Arr.head,
      ),
    save: ({ body, id, revision }: Checkpoint, expected: number) =>
      Effect.filterOrFail(
        db.change(
          `insert into steps select ?1, ?2, ?3 where ?4 = 0 or exists (select 1 from steps where id = ?1)
           on conflict (id) do update set revision = excluded.revision, body = excluded.body where revision = ?4`,
          id,
          revision,
          body,
          expected,
        ),
        (saved) => saved === 1,
        () => RevisionConflict.make({ id, expected }),
      ),
  }))

/** Everything the shop writes down: seats, orders, cancellations, tickets, what buyers were told, and saved steps. */
export class Shop extends Context.Service<Shop, Effect.Success<ReturnType<typeof make>>>()(
  '@systemfsoftware/effect-machine/examples/box-office/shop',
) {
  static readonly layer = (folder: string) => Layer.effect(Shop, make(folder))
}

export const shopStore = Layer.effect(
  Store,
  Effect.map(Shop, ({ load, save }) => ({ load, save: (step, expected) => Effect.asVoid(save(step, expected)) })),
)

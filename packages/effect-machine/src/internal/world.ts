import * as Effect from 'effect/Effect'
import * as Option from 'effect/Option'
import * as Predicate from 'effect/Predicate'
import type * as Schema from 'effect/Schema'
import type { Batch, Move, Store, Waiting } from '../Store.js'
import { Unavailable } from '../Store.schema.js'
import { Hearing } from './hearing.js'

/** @internal */
export type Crash = 'before' | 'after'

/** @internal */
export type Stored = ReadonlyMap<string, Schema.Json>

/** @internal */
export interface Saved {
  readonly batch: Batch
  readonly before: Stored
  readonly after: Stored
  readonly sent: boolean
  readonly heard: ReadonlyMap<object, object>
}

/** @internal */
export interface Scene {
  readonly records: Stored
  readonly waiting: ReadonlyMap<string, Waiting>
}

/** @internal */
export const opening: Scene = { records: new Map(), waiting: new Map() }

/**
 * What the next save meets: a crash, or another command that gets there first.
 *
 * @internal
 */
export interface Meeting {
  readonly pick?: number
  readonly crash?: Crash | undefined
  readonly first?: Effect.Effect<void> | undefined
}

/** @internal */
export const nameOf = ({ key, record }: { readonly record: string; readonly key: string }) => `${record}\n${key}`

/** @internal */
export const dueTime = ({ until }: Waiting): number =>
  Predicate.isTagged(until, 'At') ? until.time : Number.POSITIVE_INFINITY

/**
 * What a crash answers. A failure of the store itself is another value, and is a fault.
 *
 * @internal
 */
export const crashed = Unavailable.make({ cause: 'the check stopped the worker here' })

/**
 * Watches a store, and makes it crash, race and deliver out of order when told to.
 *
 * @internal
 */
export const worldOver = (
  { from, real, saw }: {
    readonly real: Store['Service']
    readonly from: Scene
    readonly saw: (saved: Saved) => void
  },
) => {
  let scene = from
  let meeting: Meeting = {}
  let read: Stored | undefined

  const note = ({ batch, decidedOn, heard }: Pick<Saved, 'batch' | 'heard'> & { readonly decidedOn: Stored }) => {
    const before = scene.records
    const waiting = new Map(scene.waiting)
    const sent = waiting.delete(batch.id)
    batch.causes.forEach((cause) => waiting.set(cause.id, { ...cause, tries: 0 }))
    const records = batch.writes.length === 0
      ? before
      : new Map([...before, ...batch.writes.map((write) => [nameOf(write), write.state] as const)])
    scene = { records, waiting }
    const isChecked = batch.writes.length > 0
    saw({ batch, before: isChecked ? before : decidedOn, after: isChecked ? records : decidedOn, heard, sent })
  }
  const store: Store['Service'] = {
    ...real,
    read: (name) =>
      Effect.suspend(() => {
        read = scene.records
        return real.read(name)
      }),
    save: Effect.fnUntraced(function*(batch) {
      const heard = (yield* Hearing).handOver()
      const decidedOn = read
      read = undefined
      const { crash, first, pick } = meeting
      meeting = pick === undefined ? {} : { pick }
      if (first !== undefined) yield* first
      if (crash === 'before') return yield* crashed
      const saved = yield* real.save(batch)
      if (saved === 'Saved') note({ batch, heard, decidedOn: decidedOn ?? scene.records })
      return crash === 'after' ? yield* crashed : saved
    }),
    move: (asked: Move) =>
      Effect.tap(real.move(asked), (moved) =>
        Effect.sync(() => {
          const held = scene.waiting.get(asked.id)
          if (moved === 'Moved' && held !== undefined) {
            scene = { ...scene, waiting: new Map([...scene.waiting, [asked.id, { ...held, ...asked.turn }]]) }
          }
        })),
    next: (now) =>
      meeting.pick === undefined || meeting.pick === 0
        ? real.next(now)
        : Effect.sync(() => {
          const due = [...scene.waiting.values()].filter((each) => dueTime(each) <= now)
          return Option.fromUndefinedOr(due[(meeting.pick ?? 0) % due.length])
        }),
  }
  return {
    store,
    scene: () => scene,
    meet: (next: Meeting) => {
      read = undefined
      meeting = next
    },
  }
}

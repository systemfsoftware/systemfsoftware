import * as Clock from 'effect/Clock'
import * as Context from 'effect/Context'
import * as Duration from 'effect/Duration'
import * as Effect from 'effect/Effect'
import * as Equal from 'effect/Equal'
import * as Match from 'effect/Match'
import * as Option from 'effect/Option'
import * as Predicate from 'effect/Predicate'
import * as Schema from 'effect/Schema'
import type { Domain, Happened, Reaction } from './Domain.js'
import { HandlingTypeId } from './Handling.js'
import type { Answer, Handler, Handling, RecordName, Row, Write } from './Handling.js'
import { OutlineTypeId } from './Keeping.js'
import type { Outline } from './Keeping.js'
import { ReusedId, Unreadable } from './Store.schema.js'
import type { Unavailable } from './Store.schema.js'
import type { Tagged, TagOf } from './TaggedData.js'

export type { RecordName, Row, Write } from './Handling.js'
export { ReusedId, Unavailable, Unreadable } from './Store.schema.js'

export interface Answered {
  readonly asked: Schema.Json
  readonly answer: Schema.Json
}

export interface Trail extends Answered {
  readonly at: number
  readonly refusals: ReadonlyArray<{ readonly answer: Schema.Json; readonly at: number }>
}

export type Until = { readonly _tag: 'At'; readonly time: number } | { readonly _tag: 'AskedFor' }

export interface Turn {
  readonly tries: number
  readonly until: Until
}

export interface Planned {
  readonly id: string
  readonly until: Until
  readonly command: Schema.Json
  readonly trail: Trail
}

export interface Waiting extends Planned {
  readonly tries: number
}

export interface Batch extends Answered {
  readonly id: string
  readonly writes: ReadonlyArray<Write>
  readonly causes: ReadonlyArray<Planned>
}

export interface Move {
  readonly id: string
  readonly seen: number
  readonly turn: Turn
}

export class Store extends Context.Service<Store, {
  readonly answer: (id: string) => Effect.Effect<Option.Option<Answered>, Unavailable>
  readonly read: (name: RecordName) => Effect.Effect<Option.Option<Row>, Unavailable>
  readonly save: (batch: Batch) => Effect.Effect<'Saved' | 'Stale' | 'Clash', Unavailable>
  readonly next: (now: number) => Effect.Effect<Option.Option<Waiting>, Unavailable>
  readonly move: (move: Move) => Effect.Effect<'Moved' | 'Stale', Unavailable>
  readonly aside: Effect.Effect<ReadonlyArray<Waiting>, Unavailable>
}>()('@systemfsoftware/effect-machine/Store') {}

export interface Request<Command> {
  readonly id: string
  readonly command: Command
}

export type Handle<Command, Refusals, Happens, Failure, Services> = <C extends Command>(
  request: Request<C>,
) => Effect.Effect<
  ReadonlyArray<Happens>,
  Refusals[TagOf<C> & keyof Refusals] | Failure | ReusedId | Unreadable | Unavailable,
  Services | Store
>

interface ReflectedDomain {
  readonly [OutlineTypeId]: Outline
  readonly reactionsTo: (happened: { readonly command: Tagged; readonly event: Tagged }) => ReadonlyArray<Reaction>
  readonly [HandlingTypeId]: Handler<Tagged, never>
}

interface Sent {
  readonly reaction: Reaction
  readonly trail: Trail
}

interface Settling extends Request<Tagged> {
  readonly row: string
  readonly sent: Option.Option<Sent>
}

// The last moment a date can name. A command that is due later waits until somebody asks for it.
const LAST_MOMENT = 8.64e15

const dueAt = (time: number): Until => time <= LAST_MOMENT ? { _tag: 'At', time } : { _tag: 'AskedFor' }

const settlerOf = (domain: ReflectedDomain) => {
  const commands = Schema.toCodecJson(Schema.Union(domain[OutlineTypeId].commands))

  const unreadable = (id: string) => ({ message }: { readonly message: string }) =>
    Unreadable.make({ id, issue: message })
  const readCommand = ({ id, stored }: { readonly id: string; readonly stored: Schema.Json }) =>
    Effect.mapError(Schema.decodeEffect(commands)(stored), unreadable(id))
  const writeCommand = ({ command, id }: Request<Tagged>) =>
    Effect.mapError(Schema.encodeEffect(commands)(command), unreadable(id))
  const readAnswer = (
    { handling, id, stored }: {
      readonly id: string
      readonly handling: Handling<Tagged, never>
      readonly stored: Schema.Json
    },
  ) => Effect.mapError(Schema.decodeEffect(handling.answers)(stored), unreadable(id))

  const handlingOf = ({ command, id }: Request<Tagged>) =>
    Effect.fromOption(domain[HandlingTypeId](command)).pipe(
      Effect.catchTag('NoSuchElementError', () => Unreadable.make({ id, issue: `no part handles "${command._tag}"` })),
    )

  const follow = (
    { answer, command, sent }: {
      readonly answer: Answer
      readonly command: Tagged
      readonly sent: Option.Option<Reaction>
    },
  ): ReadonlyArray<Reaction> =>
    Match.valueTags(answer, {
      Accepted: ({ events }) => events.flatMap((event) => domain.reactionsTo({ command, event })),
      Refused: ({ refusal }) => Option.match(sent, { onNone: () => [], onSome: ({ refused }) => refused(refusal) }),
    })

  const pick = (
    { at, id, reactions }: { readonly id: string; readonly at: number; readonly reactions: ReadonlyArray<Reaction> },
  ) =>
    Effect.fromOption(Option.fromUndefinedOr(reactions[at])).pipe(
      Effect.catchTag('NoSuchElementError', () =>
        Unreadable.make({ id, issue: `its cause no longer sends ${at + 1} commands` })),
    )

  const retrace = Effect.fnUntraced(function*({ id, trail }: { readonly id: string; readonly trail: Trail }) {
    const command = yield* readCommand({ id, stored: trail.asked })
    const handling = yield* handlingOf({ id, command })
    const answer = yield* readAnswer({ id, handling, stored: trail.answer })
    const first = yield* pick({ id, at: trail.at, reactions: follow({ answer, command, sent: Option.none() }) })
    return yield* Effect.reduce(
      trail.refusals,
      () => first,
      (reaction, { answer: stored, at }) =>
        handlingOf({ id, command: reaction.command }).pipe(
          Effect.flatMap((refusing) => readAnswer({ id, handling: refusing, stored })),
          Effect.flatMap((refused) =>
            pick({
              id,
              at,
              reactions: follow({ answer: refused, command: reaction.command, sent: Option.some(reaction) }),
            })
          ),
        ),
    )
  })

  const attempt = Effect.fnUntraced(function*({ command, id, row, sent }: Settling) {
    const store = yield* Store
    const asked = yield* writeCommand({ id, command })
    const handling = yield* handlingOf({ id, command })
    const earlier = yield* store.answer(row)
    if (Option.isSome(earlier)) {
      return Equal.equals(earlier.value.asked, asked)
        ? Option.some(yield* readAnswer({ id, handling, stored: earlier.value.answer }))
        : yield* ReusedId.make({ id })
    }
    const { answer, writes } = yield* handling.run(store.read)
    const answered = yield* Effect.mapError(Schema.encodeEffect(handling.answers)(answer), unreadable(id))
    const now = yield* Clock.currentTimeMillis
    const trailOf = (at: number): Trail =>
      Option.match(Option.filter(sent, () => Predicate.isTagged(answer, 'Refused')), {
        onNone: () => ({ asked, answer: answered, at, refusals: [] }),
        onSome: ({ trail }) => ({ ...trail, refusals: [...trail.refusals, { answer: answered, at }] }),
      })
    const reactions = follow({ answer, command, sent: Option.map(sent, ({ reaction }) => reaction) })
    const causes = yield* Effect.forEach(
      reactions,
      (reaction, at) =>
        writeCommand({ id, command: reaction.command }).pipe(
          Effect.map((stored) => ({
            id: `${row}/${at}`,
            until: dueAt(now + Duration.toMillis(reaction.after)),
            command: stored,
            trail: trailOf(at),
          })),
        ),
    )
    const saved = yield* store.save({ id: row, asked, answer: answered, writes, causes })
    if (saved === 'Clash') {
      return yield* Unreadable.make({ id, issue: 'it causes a command whose id is already in use' })
    }
    return saved === 'Saved' ? Option.some(answer) : Option.none()
  })

  const settle = (settling: Settling): Effect.Effect<Answer, Tagged, Store> =>
    Effect.flatMap(
      attempt(settling),
      Option.match({ onNone: () => settle(settling), onSome: (answer) => Effect.succeed(answer) }),
    )

  return { readCommand, retrace, settle, writeCommand }
}

export function handle<Command, Event, Refusals, Inside extends Happened<Tagged, Tagged>, Failure, Services>(
  domain: Domain<Command, Event, Refusals, Inside, Failure, Services>,
): Handle<Command, Refusals, Inside['event'], Failure, Services>
export function handle(domain: ReflectedDomain): object {
  const { settle } = settlerOf(domain)
  return ({ command, id }: Request<Tagged>) =>
    settle({ id, row: `${id.length}:${id}`, command, sent: Option.none() }).pipe(
      Effect.flatMap(
        Match.valueTags({
          Accepted: ({ events }) => Effect.succeed(events),
          Refused: ({ refusal }) => Effect.fail(refusal),
        }),
      ),
    )
}

const MOST_TRIES = 10

const waitAfter = (tries: number): Duration.Duration => Duration.min(Duration.minutes(2 ** tries), Duration.days(1))

const nextTurn = ({ now, tries }: { readonly now: number; readonly tries: number }): Turn =>
  tries >= MOST_TRIES
    ? { tries, until: { _tag: 'AskedFor' } }
    : { tries: tries + 1, until: dueAt(now + Duration.toMillis(waitAfter(tries))) }

/** The sent commands that failed ten times. They wait for `retry`; nothing else waits for them. */
export const aside: Effect.Effect<ReadonlyArray<Waiting>, Unavailable, Store> = Effect.flatMap(
  Store,
  (store) => store.aside,
)

/** Makes a command that was set aside due now, with all its tries back. */
export const retry = Effect.fnUntraced(function*(id: string) {
  const store = yield* Store
  const now = yield* Clock.currentTimeMillis
  const found = (yield* store.aside).find((waiting) => waiting.id === id)
  if (found === undefined) return 'NotAside'
  yield* store.move({ id, seen: found.tries, turn: { tries: 0, until: dueAt(now) } })
  return 'Due'
})

/**
 * Runs one of the sent commands that have been due the longest. Its next try is put off before it runs, so a command that
 * fails or crashes never holds up another. Work outside the store may run again when it takes longer than that.
 */
export function deliver<Command, Event, Refusals, Inside extends Happened<Tagged, Tagged>, Failure, Services>(
  domain: Domain<Command, Event, Refusals, Inside, Failure, Services>,
): Effect.Effect<'Delivered' | 'Idle' | 'SetAside', Failure | ReusedId | Unreadable | Unavailable, Services | Store>
export function deliver(domain: ReflectedDomain): object {
  const { readCommand, retrace, settle, writeCommand } = settlerOf(domain)
  const run = Effect.fnUntraced(function*({ command: stored, id, trail }: Waiting) {
    const reaction = yield* retrace({ id, trail })
    const command = yield* readCommand({ id, stored })
    const sends = yield* writeCommand({ id, command: reaction.command })
    if (!Equal.equals(sends, stored)) {
      return yield* Unreadable.make({ id, issue: `its cause now sends another "${reaction.command._tag}"` })
    }
    yield* settle({ id, row: id, command, sent: Option.some({ reaction, trail }) })
    return 'Delivered'
  })
  const turnOf = Effect.fnUntraced(function*(waiting: Waiting) {
    const store = yield* Store
    const turn = nextTurn({ now: yield* Clock.currentTimeMillis, tries: waiting.tries })
    const moved = yield* store.move({ id: waiting.id, seen: waiting.tries, turn })
    if (moved === 'Stale') return yield* take
    return Predicate.isTagged(turn.until, 'AskedFor') ? 'SetAside' : yield* run(waiting)
  })
  const take: Effect.Effect<string, Tagged, Store> = Effect.gen(function*() {
    const store = yield* Store
    const due = yield* store.next(yield* Clock.currentTimeMillis)
    return yield* Option.match(due, { onNone: () => Effect.succeed('Idle'), onSome: turnOf })
  })
  return take
}

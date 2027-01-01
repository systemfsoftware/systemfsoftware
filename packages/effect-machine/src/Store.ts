import * as Clock from 'effect/Clock'
import * as Context from 'effect/Context'
import * as Duration from 'effect/Duration'
import * as Effect from 'effect/Effect'
import * as Equal from 'effect/Equal'
import * as Match from 'effect/Match'
import * as Option from 'effect/Option'
import * as Predicate from 'effect/Predicate'
import * as Schema from 'effect/Schema'
import type { Domain, Reaction } from './Domain.js'
import { HandlingTypeId } from './Handling.js'
import type { Answer, Handler, Handling, RecordName, Row, Write } from './Handling.js'
import { ReusedId, Unreadable } from './Store.schema.js'
import type { Unavailable } from './Store.schema.js'
import type { Tagged, TaggedSchema, TagOf } from './TaggedData.js'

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

export interface Waiting {
  readonly id: string
  readonly due: number
  readonly command: Schema.Json
  readonly trail: Trail
}

export interface Batch extends Answered {
  readonly id: string
  readonly writes: ReadonlyArray<Write>
  readonly waiting: ReadonlyArray<Waiting>
}

export class Store extends Context.Service<Store, {
  readonly answer: (id: string) => Effect.Effect<Option.Option<Answered>, Unavailable>
  readonly read: (name: RecordName) => Effect.Effect<Option.Option<Row>, Unavailable>
  readonly save: (batch: Batch) => Effect.Effect<'Saved' | 'Stale', Unavailable>
  readonly next: (now: number) => Effect.Effect<Option.Option<Waiting>, Unavailable>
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
  readonly commands: ReadonlyArray<TaggedSchema>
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

const settlerOf = (domain: ReflectedDomain) => {
  const commands = Schema.toCodecJson(Schema.Union(domain.commands))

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
    const waiting = yield* Effect.forEach(
      reactions,
      (reaction, at) =>
        writeCommand({ id, command: reaction.command }).pipe(
          Effect.map((stored) => ({
            id: `${row}/${at}`,
            due: now + Duration.toMillis(reaction.after),
            command: stored,
            trail: trailOf(at),
          })),
        ),
    )
    const saved = yield* store.save({ id: row, asked, answer: answered, writes, waiting })
    return saved === 'Saved' ? Option.some(answer) : Option.none()
  })

  const settle = (settling: Settling): Effect.Effect<Answer, Tagged, Store> =>
    Effect.flatMap(
      attempt(settling),
      Option.match({ onNone: () => settle(settling), onSome: (answer) => Effect.succeed(answer) }),
    )

  return { readCommand, retrace, settle, writeCommand }
}

export function handle<Command, Event, Refusals, Happens, Failure, Services>(
  domain: Domain<Command, Event, Refusals, Happens, Failure, Services>,
): Handle<Command, Refusals, Happens, Failure, Services>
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

export function deliver<Command, Event, Refusals, Happens, Failure, Services>(
  domain: Domain<Command, Event, Refusals, Happens, Failure, Services>,
): Effect.Effect<'Delivered' | 'Idle', Failure | ReusedId | Unreadable | Unavailable, Services | Store>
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
  return Effect.gen(function*() {
    const store = yield* Store
    const due = yield* store.next(yield* Clock.currentTimeMillis)
    return yield* Option.match(due, { onNone: () => Effect.succeed('Idle'), onSome: run })
  })
}

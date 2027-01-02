import * as Duration from 'effect/Duration'
import * as Effect from 'effect/Effect'
import * as Option from 'effect/Option'
import * as Predicate from 'effect/Predicate'
import type * as Types from 'effect/Types'
import { HandlingTypeId } from './Handling.js'
import type { Handling } from './Handling.js'
import { tagsOf } from './internal/schema-tags.js'
import { refuseSharedName, refuseSharedTag } from './internal/tagged-data.js'
import { OutlineTypeId } from './Keeping.js'
import type { Outline } from './Keeping.js'
import { MembersTypeId, PartTypeId, SentTypeId } from './Part.js'
import type {
  AnyPart,
  CommandIn,
  EventIn,
  FailureIn,
  Homeless,
  MembersIn,
  Part,
  RefusalOf,
  RefusalsOf,
  SchemaOf,
  ServicesIn,
} from './Part.js'
import type { AnswerOf, Leftover, Named, Tagged, TaggedSchema, TagOf } from './TaggedData.js'

export type { Answer, Handled, Handler, Handling, HandlingTypeId, Read } from './Handling.js'
export type { Outline, OutlineTypeId } from './Keeping.js'
export type {
  AnyPart,
  CommandIn,
  EventIn,
  FailureIn,
  Homeless,
  Lacking,
  MembersIn,
  MembersTypeId,
  Part,
  PartTypeId,
  RefusalOf,
  RefusalsIn,
  RefusalsOf,
  Refusing,
  SchemaOf,
  SentTypeId,
  ServicesIn,
} from './Part.js'

const PublishTypeId: unique symbol = Symbol.for('@systemfsoftware/effect-machine/Domain/publish')

export interface Publish {
  readonly [PublishTypeId]: typeof PublishTypeId
}

export const publish: Publish = { [PublishTypeId]: PublishTypeId }

export interface Reaction<Command = Tagged> {
  readonly command: Command
  readonly after: Duration.Duration
  refused<Refusal extends Tagged>(this: void, refusal: Refusal): ReadonlyArray<Reaction<Command>>
}

const CausesTypeId: unique symbol = Symbol.for('@systemfsoftware/effect-machine/Domain/causes')

export interface Sent<P extends AnyPart, Tag = string> extends Reaction<CommandIn<P>> {
  readonly [SentTypeId]: Types.Invariant<P>
  readonly [CausesTypeId]: Types.Covariant<Tag>
}

type Answering<Refusal, P extends AnyPart> = {
  readonly [Tag in TagOf<Refusal>]: (refusal: Named<Refusal, Tag>) => ReadonlyArray<Sent<P>>
}

type Answers<Refusal, P extends AnyPart> = [Refusal] extends [never] ? { readonly refused?: never }
  : { readonly refused: Answering<Refusal, P> }

type TagsSentBy<Answer> = Answer extends ReadonlyArray<infer One>
  ? One extends { readonly [CausesTypeId]: Types.Covariant<infer Tag> } ? Tag : never
  : never

type TagsSentIn<Table> = Table extends object
  ? { readonly [Key in keyof Table]: TagsSentBy<AnswerOf<Table[Key]>> }[keyof Table]
  : never

export type Message<P extends AnyPart, Command, Refused = object> =
  & { readonly command: Command; readonly after?: Duration.Duration; readonly refused?: Refused }
  & Answers<RefusalOf<P, TagOf<Command>>, P>

export interface Reacting<P extends AnyPart> {
  readonly send: <Command extends CommandIn<P>, Refused = Record<never, never>>(
    message:
      & Message<P, Command, Refused>
      & Leftover<Exclude<keyof Refused, TagOf<RefusalOf<P, TagOf<Command>>>>, 'is not a refusal of this command'>,
  ) => Sent<P, TagOf<Command> | TagsSentIn<Refused>>
}

type Reactions<P extends AnyPart> = {
  readonly [Tag in TagOf<EventIn<P>>]: Publish | ((event: Named<EventIn<P>, Tag>) => ReadonlyArray<Sent<P>>)
}

type KeysOf<Table> = Table extends object ? keyof Table : never

type Published<Event, Table> = Event extends Tagged
  ? Event['_tag'] extends keyof Table ? [Extract<Table[Event['_tag']], Publish>] extends [never] ? never : Event : never
  : never

export interface Happened<Command, Event> {
  readonly command: Command
  readonly event: Event
}

type InsideOf<P extends AnyPart> = P extends { readonly reactionsTo: (happened: infer Inside) => object } ? Inside
  : Happened<CommandIn<P>, EventIn<P>>

type Joined<Inside> = Inside extends Happened<infer Command, infer Event> ? [command: Command, event: Event] : never

export type HappensIn<P extends AnyPart> = Happened<Joined<InsideOf<P>>[0], Joined<InsideOf<P>>[1]>

export interface Domain<Command, Event, Refusals, Inside extends Happened<Tagged, Tagged>, Failure, Services>
  extends Part<Command, Event, Refusals, Failure, Services>
{
  readonly reactionsTo: (happened: Inside) => ReadonlyArray<Reaction<Inside['command']>>
}

export type Unsent<P extends AnyPart, Asked, Table> = Exclude<
  TagOf<CommandIn<P>>,
  TagOf<Asked> | TagOf<CommandIn<MembersIn<P>>> | TagsSentIn<Table>
>

export interface Declared<P extends AnyPart, Asked> {
  readonly when: <Table extends Reactions<P>>(
    react: (
      to: Reacting<P>,
    ) =>
      & Table
      & Leftover<Exclude<KeysOf<Table>, TagOf<EventIn<P>>>, 'is not an event of this domain'>
      & Leftover<Unsent<P, Asked, Table>, 'is sent by nobody; send it, or add it to asks'>,
  ) => Domain<Asked, Published<EventIn<P>, Table>, RefusalsOf<P>, HappensIn<P>, FailureIn<P>, ServicesIn<P>>
}

type ReflectedAnswer = (said: Tagged) => ReadonlyArray<Reaction>
type ReflectedTable = Readonly<Record<string, Publish | ReflectedAnswer>>
type ReflectedPart = AnyPart & {
  readonly [MembersTypeId]?: ReadonlyArray<AnyPart>
  readonly reactionsTo?: (happened: Happened<Tagged, Tagged>) => ReadonlyArray<Reaction>
}
interface ReflectedMessage {
  readonly command: Tagged
  readonly after?: Duration.Duration
  readonly refused?: Readonly<Record<string, ReflectedAnswer>>
}
interface ReflectedShape {
  readonly name: string
  readonly asks: ReadonlyArray<TaggedSchema>
  readonly parts: ReadonlyArray<ReflectedPart>
}

const invariant = (part: AnyPart) => part
const covariant = (tag: never) => tag

const send = ({ after = Duration.zero, command, refused = {} }: ReflectedMessage): Sent<AnyPart> => ({
  [SentTypeId]: invariant,
  [CausesTypeId]: covariant,
  command,
  after,
  refused: (refusal) => {
    const answer = Object.hasOwn(refused, refusal._tag) ? refused[refusal._tag] : undefined
    if (answer === undefined) throw new TypeError(`"${command._tag}" has no answer to the refusal "${refusal._tag}"`)
    return answer(refusal)
  },
})

const within = (name: string) =>
<Failure, Services>({ answers, run }: Handling<Failure, Services>): Handling<
  Failure,
  Services
> => ({
  answers,
  run: (read) =>
    run(({ key, record }) => read({ key, record: `${name}/${record}` })).pipe(
      Effect.map(({ answer, writes }) => ({
        answer,
        writes: writes.map((write) => ({ ...write, record: `${name}/${write.record}` })),
      })),
    ),
})

const carries = (schemas: ReadonlyArray<TaggedSchema>, { _tag }: Tagged): boolean =>
  schemas.some((schema) => tagsOf(schema).includes(_tag))

export function make<
  const Parts extends readonly [AnyPart, ...ReadonlyArray<AnyPart>],
  const Asks extends readonly [TaggedSchema, ...ReadonlyArray<TaggedSchema>],
>(
  shape:
    & { readonly name: string; readonly asks: Asks; readonly parts: Parts }
    & { readonly asks: ReadonlyArray<SchemaOf<CommandIn<NoInfer<Parts>[number]>>> }
    & Leftover<
      Homeless<Parts[number]>,
      'belongs to a lifecycle that is decided over and is not a part; add it to parts'
    >,
): Declared<Parts[number], Asks[number]['Type']>
export function make({ asks, name, parts }: ReflectedShape): object {
  const owner = `domain "${name}"`
  const outlines = parts.map((part) => part[OutlineTypeId])
  const commands = outlines.flatMap((own) => own.commands)
  const events = parts.flatMap((part) => part.events)
  refuseSharedName({ owner, parts })
  const missing = parts.flatMap((part) => part[MembersTypeId] ?? []).find((member) => !parts.includes(member))
  if (missing !== undefined) throw new TypeError(`${owner}: "${missing.name}" is decided over and is not a part`)
  refuseSharedTag({ owner, kind: 'commands', schemas: commands })
  refuseSharedTag({ owner, kind: 'events', schemas: events })

  const outline: Outline = {
    commands,
    keeps: outlines.flatMap(({ keeps }) => keeps.map((kept) => ({ ...kept, record: `${name}/${kept.record}` }))),
    events: outlines.flatMap(({ events: own }) => own),
    errors: outlines.flatMap(({ errors }) => errors),
    hears: outlines.flatMap(({ hears }) => hears),
  }

  return {
    when: (react: (to: { readonly send: typeof send }) => ReflectedTable) => {
      const table = react({ send })
      const answer = (event: Tagged): ReadonlyArray<Reaction> => {
        const reaction = table[event._tag]
        return Predicate.isFunction(reaction) ? reaction(event) : []
      }
      return {
        [PartTypeId]: (refusals: never) => refusals,
        [HandlingTypeId]: (command: Tagged) =>
          Option.map(Option.firstSomeOf(parts.map((part) => part[HandlingTypeId](command))), within(name)),
        name,
        commands: asks,
        events: events.filter((event) => tagsOf(event).some((tag) => table[tag] === publish)),
        [OutlineTypeId]: outline,
        reactionsTo: (happened: Happened<Tagged, Tagged>) =>
          parts.filter((part) => carries(part[OutlineTypeId].commands, happened.command)).flatMap((part) => [
            ...part.reactionsTo?.(happened) ?? [],
            ...carries([part, ...part[MembersTypeId] ?? []].flatMap(({ events: own }) => own), happened.event)
              ? answer(happened.event)
              : [],
          ]),
      }
    },
  }
}

export type {
  Answering,
  Answers,
  CausesTypeId,
  InsideOf,
  Joined,
  KeysOf,
  Published,
  PublishTypeId,
  Reactions,
  TagsSentBy,
  TagsSentIn,
}

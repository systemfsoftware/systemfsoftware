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
  Part,
  RefusalOf,
  RefusalsOf,
  ServicesIn,
} from './Part.js'
import type { Leftover, Named, Tagged, TaggedSchema, TagOf } from './TaggedData.js'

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

export interface Sent<P extends AnyPart> extends Reaction<CommandIn<P>> {
  readonly [SentTypeId]: Types.Invariant<P>
}

type Answering<Refusal, P extends AnyPart> = {
  readonly [Tag in TagOf<Refusal>]: (refusal: Named<Refusal, Tag>) => ReadonlyArray<Sent<P>>
}

type Answers<Refusal, P extends AnyPart> = [Refusal] extends [never] ? { readonly refused?: never }
  : { readonly refused: Answering<Refusal, P> }

export type Message<P extends AnyPart, Command> =
  & { readonly command: Command; readonly after?: Duration.Duration }
  & Answers<RefusalOf<P, TagOf<Command>>, P>

export interface Reacting<P extends AnyPart> {
  readonly send: <Command extends CommandIn<P>>(message: Message<P, Command>) => Sent<P>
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

type HappensIn<P extends AnyPart> = P extends
  { readonly reactionsTo: (happened: Happened<never, infer Event>) => object } ? Event
  : EventIn<P>

export interface Domain<Command, Event, Refusals, Happens, Failure, Services>
  extends Part<Command, Event, Refusals, Failure, Services>
{
  readonly reactionsTo: (happened: Happened<Command, Happens>) => ReadonlyArray<Reaction<Command>>
}

export interface Declared<P extends AnyPart> {
  readonly when: <Table extends Reactions<P>>(
    react: (
      to: Reacting<P>,
    ) => Table & Leftover<Exclude<KeysOf<Table>, TagOf<EventIn<P>>>, 'is not an event of this domain'>,
  ) => Domain<CommandIn<P>, Published<EventIn<P>, Table>, RefusalsOf<P>, HappensIn<P>, FailureIn<P>, ServicesIn<P>>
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
  readonly parts: ReadonlyArray<ReflectedPart>
}

const invariant = (part: AnyPart) => part

const send = ({ after = Duration.zero, command, refused = {} }: ReflectedMessage): Sent<AnyPart> => ({
  [SentTypeId]: invariant,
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

export function make<const Parts extends readonly [AnyPart, ...ReadonlyArray<AnyPart>]>(
  shape:
    & { readonly name: string; readonly parts: Parts }
    & Leftover<
      Homeless<Parts[number]>,
      'belongs to a lifecycle that is decided over and is not a part; add it to parts'
    >,
): Declared<Parts[number]>
export function make({ name, parts }: ReflectedShape): object {
  const owner = `domain "${name}"`
  const commands = parts.flatMap((part) => part.commands)
  const events = parts.flatMap((part) => part.events)
  refuseSharedName({ owner, parts })
  const missing = parts.flatMap((part) => part[MembersTypeId] ?? []).find((member) => !parts.includes(member))
  if (missing !== undefined) throw new TypeError(`${owner}: "${missing.name}" is decided over and is not a part`)
  refuseSharedTag({ owner, kind: 'commands', schemas: commands })
  refuseSharedTag({ owner, kind: 'events', schemas: events })

  const outlines = parts.map((part) => part[OutlineTypeId])
  const outline: Outline = {
    keeps: outlines.flatMap(({ keeps }) => keeps.map((kept) => ({ ...kept, record: `${name}/${kept.record}` }))),
    events: outlines.flatMap(({ events: own }) => own),
    errors: outlines.flatMap(({ errors }) => errors),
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
        commands,
        events: events.filter((event) => tagsOf(event).some((tag) => table[tag] === publish)),
        [OutlineTypeId]: outline,
        reactionsTo: (happened: Happened<Tagged, Tagged>) =>
          parts.filter((part) => carries(part.commands, happened.command)).flatMap((part) => [
            ...part.reactionsTo?.(happened) ?? [],
            ...carries([part, ...part[MembersTypeId] ?? []].flatMap(({ events: own }) => own), happened.event)
              ? answer(happened.event)
              : [],
          ]),
      }
    },
  }
}

export type { Answering, Answers, HappensIn, KeysOf, Published, PublishTypeId, Reactions }

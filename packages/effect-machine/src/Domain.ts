import * as Duration from 'effect/Duration'
import * as Predicate from 'effect/Predicate'
import type * as Types from 'effect/Types'
import { tagsOf } from './internal/schema-tags.js'
import { refuseSharedTag } from './internal/tagged-data.js'
import { PartTypeId, SentTypeId } from './Part.js'
import type { AnyPart, CommandIn, EventIn, Part, RefusalOf, RefusalsOf } from './Part.js'
import type { Leftover, Named, Tagged, TaggedSchema, TagOf } from './TaggedData.js'

export type {
  AnyPart,
  CommandIn,
  EventIn,
  Part,
  PartTypeId,
  RefusalOf,
  RefusalsIn,
  RefusalsOf,
  SchemaOf,
  SentTypeId,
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

export interface Domain<Command, Event, Refusals, Happens> extends Part<Command, Event, Refusals> {
  readonly reactionsTo: (happened: Happened<Command, Happens>) => ReadonlyArray<Reaction<Command>>
}

export interface Declared<P extends AnyPart> {
  readonly when: <Table extends Reactions<P>>(
    react: (
      to: Reacting<P>,
    ) => Table & Leftover<Exclude<KeysOf<Table>, TagOf<EventIn<P>>>, 'is not an event of this domain'>,
  ) => Domain<CommandIn<P>, Published<EventIn<P>, Table>, RefusalsOf<P>, HappensIn<P>>
}

type ReflectedAnswer = (said: Tagged) => ReadonlyArray<Reaction>
type ReflectedTable = Readonly<Record<string, Publish | ReflectedAnswer>>
type ReflectedPart = AnyPart & {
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

const carries = (schemas: ReadonlyArray<TaggedSchema>, { _tag }: Tagged): boolean =>
  schemas.some((schema) => tagsOf(schema).includes(_tag))

export function make<const Parts extends readonly [AnyPart, ...ReadonlyArray<AnyPart>]>(
  shape: { readonly name: string; readonly parts: Parts },
): Declared<Parts[number]>
export function make({ name, parts }: ReflectedShape): object {
  const owner = `domain "${name}"`
  const commands = parts.flatMap((part) => part.commands)
  const events = parts.flatMap((part) => part.events)
  refuseSharedTag({ owner, kind: 'commands', schemas: commands })
  refuseSharedTag({ owner, kind: 'events', schemas: events })

  return {
    when: (react: (to: { readonly send: typeof send }) => ReflectedTable) => {
      const table = react({ send })
      const answer = (event: Tagged): ReadonlyArray<Reaction> => {
        const reaction = table[event._tag]
        return Predicate.isFunction(reaction) ? reaction(event) : []
      }
      return {
        [PartTypeId]: (refusals: never) => refusals,
        name,
        commands,
        events: events.filter((event) => tagsOf(event).every((tag) => table[tag] === publish)),
        reactionsTo: (happened: Happened<Tagged, Tagged>) =>
          parts.filter((part) => carries(part.commands, happened.command)).flatMap((part) => [
            ...part.reactionsTo?.(happened) ?? [],
            ...carries(part.events, happened.event) ? answer(happened.event) : [],
          ]),
      }
    },
  }
}

export type { Answering, Answers, HappensIn, KeysOf, Published, PublishTypeId, Reactions }

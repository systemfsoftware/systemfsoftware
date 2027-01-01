import * as Duration from 'effect/Duration'
import * as Predicate from 'effect/Predicate'
import { tagsOf } from './internal/schema-tags.js'
import { refuseSharedTag } from './internal/tagged-data.js'
import { PartTypeId } from './Part.js'
import type { AnyPart, CommandIn, EventIn, Part, RefusalOf, RefusalsOf } from './Part.js'
import type { Leftover, Named, Tagged, TagOf } from './TaggedData.js'

export const publish: unique symbol = Symbol.for('@systemfsoftware/effect-machine/Domain/publish')
export type Publish = typeof publish

export interface Reaction<Command = Tagged> {
  readonly command: Command
  readonly after: Duration.Duration
  refused<Refusal extends Tagged>(this: void, refusal: Refusal): ReadonlyArray<Reaction<Command>>
}

type Answering<Refusal, Within> = {
  readonly [Tag in TagOf<Refusal>]: (refusal: Named<Refusal, Tag>) => ReadonlyArray<Reaction<Within>>
}

type Answers<Refusal, Within> = [Refusal] extends [never] ? { readonly refused?: never }
  : { readonly refused: Answering<Refusal, Within> }

export type Message<P extends AnyPart, Command> =
  & { readonly command: Command; readonly after?: Duration.Duration }
  & Answers<RefusalOf<P, TagOf<Command>>, CommandIn<P>>

export interface Reacting<P extends AnyPart> {
  readonly send: <Command extends CommandIn<P>>(message: Message<P, Command>) => Reaction<CommandIn<P>>
}

type Reactions<Event, Within> = {
  readonly [Tag in TagOf<Event>]: Publish | ((event: Named<Event, Tag>) => ReadonlyArray<Reaction<Within>>)
}

type Published<Event, Table> = Event extends Tagged
  ? Event['_tag'] extends keyof Table ? Table[Event['_tag']] extends Publish ? Event : never : never
  : never

type HappensIn<P extends AnyPart> = P extends { readonly reactionsTo: (event: infer Event) => object } ? Event
  : EventIn<P>

export interface Domain<Command, Event, Refusals, Happens> extends Part<Command, Event, Refusals> {
  readonly reactionsTo: (event: Happens) => ReadonlyArray<Reaction<Command>>
}

export interface Declared<P extends AnyPart> {
  readonly when: <Table extends Reactions<EventIn<P>, CommandIn<P>>>(
    react: (
      to: Reacting<P>,
    ) => Table & Leftover<Exclude<keyof Table, TagOf<EventIn<P>>>, 'is not an event of this domain'>,
  ) => Domain<CommandIn<P>, Published<EventIn<P>, Table>, RefusalsOf<P>, HappensIn<P>>
}

type ReflectedAnswer = (said: Tagged) => ReadonlyArray<Reaction>
type ReflectedTable = Readonly<Record<string, Publish | ReflectedAnswer>>
type ReflectedPart = AnyPart & { readonly reactionsTo?: ReflectedAnswer }
interface ReflectedMessage {
  readonly command: Tagged
  readonly after?: Duration.Duration
  readonly refused?: Readonly<Record<string, ReflectedAnswer>>
}
interface ReflectedShape {
  readonly name: string
  readonly parts: ReadonlyArray<ReflectedPart>
}

const send = ({ after = Duration.zero, command, refused = {} }: ReflectedMessage): Reaction => ({
  command,
  after,
  refused: (refusal) => refused[refusal._tag]?.(refusal) ?? [],
})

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
      const table = new Map(Object.entries(react({ send })))
      const answer = (event: Tagged): ReadonlyArray<Reaction> => {
        const reaction = table.get(event._tag)
        return Predicate.isFunction(reaction) ? reaction(event) : []
      }
      return {
        [PartTypeId]: (refusals: never) => refusals,
        name,
        commands,
        events: events.filter((event) => tagsOf(event).some((tag) => table.get(tag) === publish)),
        reactionsTo: (event: Tagged) => [
          ...parts.flatMap((part) => part.reactionsTo?.(event) ?? []),
          ...answer(event),
        ],
      }
    },
  }
}

import type * as Schema from 'effect/Schema'
import type * as Types from 'effect/Types'
import type { Top } from './Failure.js'
import type { Handler, HandlingTypeId } from './Handling.js'
import type { Outline, OutlineTypeId } from './Keeping.js'
import type { Storable, Tagged, TagOf } from './TaggedData.js'

export const PartTypeId: unique symbol = Symbol.for('@systemfsoftware/effect-machine/Part')

export const MembersTypeId: unique symbol = Symbol.for('@systemfsoftware/effect-machine/Members')

export const SentTypeId: unique symbol = Symbol.for('@systemfsoftware/effect-machine/Sent')

export type SchemaOf<T> = Schema.Constraint & Storable & { readonly Type: T }

export interface Part<Command, Event, Refusals, Failure, Services> {
  readonly [PartTypeId]: Types.Covariant<Refusals>
  readonly [HandlingTypeId]: Handler<Failure, Services>
  readonly [OutlineTypeId]: Outline
  readonly name: string
  readonly commands: ReadonlyArray<SchemaOf<Command>>
  readonly events: ReadonlyArray<SchemaOf<Event>>
}

export type AnyPart = Part<Tagged, Tagged, object, Top, Top>

export type MembersIn<P extends AnyPart> = P extends
  { readonly [MembersTypeId]: ReadonlyArray<infer Member extends AnyPart> } ? Member
  : never

export type CommandIn<P extends AnyPart> = P['commands'][number]['Type']

export type EventIn<P extends AnyPart> = P['events'][number]['Type']

export type Lacking<P extends AnyPart, Member extends AnyPart> = Member extends AnyPart
  ? [Member] extends [P] ? never : TagOf<CommandIn<Member>>
  : never

/** The commands of lifecycles that a part decides over but that are not among the given parts. */
export type Homeless<P extends AnyPart> = Lacking<P, MembersIn<P>>

export type FailureIn<P extends AnyPart> = P extends { readonly [HandlingTypeId]: Handler<infer Failure, Top> }
  ? Failure
  : never

export type ServicesIn<P extends AnyPart> = P extends { readonly [HandlingTypeId]: Handler<Top, infer Services> }
  ? Services
  : never

export type RefusalsIn<P extends AnyPart> = P extends { readonly [PartTypeId]: Types.Covariant<infer Refusals> }
  ? Refusals
  : never

export type RefusalOf<P extends AnyPart, Tag> = P extends AnyPart
  ? { readonly [Each in Tag & keyof RefusalsIn<P>]: RefusalsIn<P>[Each] }[Tag & keyof RefusalsIn<P>]
  : never

export type Refusing<P extends AnyPart> = P extends AnyPart ? keyof RefusalsIn<P> : never

export type RefusalsOf<P extends AnyPart> = {
  readonly [Tag in Refusing<P>]: RefusalOf<P, Tag>
}

import type * as Schema from 'effect/Schema'
import type * as Types from 'effect/Types'
import type { Tagged, TagOf } from './TaggedData.js'

export const PartTypeId: unique symbol = Symbol.for('@systemfsoftware/effect-machine/Part')

export const SentTypeId: unique symbol = Symbol.for('@systemfsoftware/effect-machine/Sent')

export type SchemaOf<T> = Schema.Constraint & { readonly Type: T; readonly DecodingServices: never }

export interface Part<Command, Event, Refusals> {
  readonly [PartTypeId]: Types.Covariant<Refusals>
  readonly name: string
  readonly commands: ReadonlyArray<SchemaOf<Command>>
  readonly events: ReadonlyArray<SchemaOf<Event>>
}

export type AnyPart = Part<Tagged, Tagged, object>

export type CommandIn<P extends AnyPart> = P['commands'][number]['Type']

export type EventIn<P extends AnyPart> = P['events'][number]['Type']

export type RefusalsIn<P extends AnyPart> = P extends { readonly [PartTypeId]: Types.Covariant<infer Refusals> }
  ? Refusals
  : never

export type RefusalOf<P extends AnyPart, Tag> = P extends AnyPart
  ? { readonly [Each in Tag & keyof RefusalsIn<P>]: RefusalsIn<P>[Each] }[Tag & keyof RefusalsIn<P>]
  : never

export type RefusalsOf<P extends AnyPart> = {
  readonly [Tag in TagOf<CommandIn<P>>]: RefusalOf<P, Tag>
}

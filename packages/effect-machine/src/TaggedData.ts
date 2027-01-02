import type * as Schema from 'effect/Schema'
import type { AtLeastTwoDistinct } from './Workflow.js'

export type Tagged = { readonly _tag: string }

export type TagOf<T> = T extends { readonly _tag: infer Tag extends string } ? Tag : never

export type AnswerOf<Fn> = Fn extends (...args: never) => infer Answer ? Answer : never

export type Named<T, Tag> = Extract<T, { readonly _tag: Tag }>

export type Leftover<Tags extends PropertyKey, Message extends string> = [Tags] extends [never] ? object
  : { readonly [Tag in Tags & string as `${Tag} ${Message}`]: never }

export interface Storable {
  readonly DecodingServices: never
  readonly EncodingServices: never
}

export type TaggedSchema = Schema.Constraint & Storable & { readonly Type: Tagged }

export type StateSchema = Schema.Constraint & Storable & {
  readonly Type: Tagged
  readonly Rebuild: Schema.Constraint & { readonly Type: Tagged }
  readonly fields: Schema.Struct.Fields
}

export type OneTag<S extends StateSchema> = string extends TagOf<S['Type']>
  ? { readonly 'this schema carries one literal tag, not string': never }
  : true extends AtLeastTwoDistinct<TagOf<S['Type']>>
    ? { readonly 'this schema carries one literal tag, not several': never }
  : object

export type DataOf<S extends StateSchema> = Omit<S['Type'], '_tag'>

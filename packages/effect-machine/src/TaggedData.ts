import type * as Schema from 'effect/Schema'
import type { AtLeastTwoDistinct } from './Workflow.js'

export type Tagged = { readonly _tag: string }

export type TagOf<T> = T extends { readonly _tag: infer Tag extends string } ? Tag : never

export type TaggedSchema = Schema.Constraint & { readonly Type: Tagged; readonly DecodingServices: never }

export type StateSchema = Schema.Constraint & {
  readonly Type: Tagged
  readonly Rebuild: Schema.Constraint & { readonly Type: Tagged }
  readonly DecodingServices: never
  readonly fields: Schema.Struct.Fields
}

export type OneTag<S extends StateSchema> = string extends TagOf<S['Type']>
  ? { readonly 'this schema carries one literal tag, not string': never }
  : true extends AtLeastTwoDistinct<TagOf<S['Type']>>
    ? { readonly 'this schema carries one literal tag, not several': never }
  : object

export type DataOf<S extends StateSchema> = Omit<S['Type'], '_tag'>

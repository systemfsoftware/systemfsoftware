import * as Data from 'effect/Data'

export type Moving = Data.TaggedEnum<{
  Moved: { readonly quantity: number }
  Kept: { readonly quantity: number }
}>
export const Moving = Data.taggedEnum<Moving>()

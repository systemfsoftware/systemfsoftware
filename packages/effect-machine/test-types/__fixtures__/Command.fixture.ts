import * as S from 'effect/Schema'

export class UntaggedCmd extends S.Class<UntaggedCmd, { readonly brand: unique symbol }>('UntaggedCmd')({
  value: S.Int,
}) {}

export const StructCmd = S.Struct({ value: S.Int })

export const UntaggedEventList = S.Array(StructCmd)

export class CommandRefused
  extends S.TaggedError<CommandRefused, { readonly brand: unique symbol }>()('CommandRefused', {
    why: S.String,
  })
{}

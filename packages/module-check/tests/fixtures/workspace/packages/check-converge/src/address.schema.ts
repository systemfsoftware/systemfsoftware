import * as S from 'effect/Schema'

export const Address = S.Struct({ street: S.String }).annotate({ identifier: 'Address' })
export type Address = typeof Address.Type

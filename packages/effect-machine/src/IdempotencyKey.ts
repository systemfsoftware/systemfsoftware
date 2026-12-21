const IdempotencyKeyBrand: unique symbol = Symbol.for('@systemfsoftware/effect-machine/IdempotencyKey')

export type IdempotencyKey = string & { readonly [IdempotencyKeyBrand]: true }

export const IdempotencyKey = Object.assign(
  (value: string): IdempotencyKey => value as IdempotencyKey,
  {
    make: (value: string): IdempotencyKey => value as IdempotencyKey,
  },
)

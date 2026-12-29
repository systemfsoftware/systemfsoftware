import { Schema as S } from 'effect'

export class OutOfStock extends S.TaggedError<OutOfStock>()('OutOfStock', {}) {}
export class CardDeclined extends S.TaggedError<CardDeclined>()('CardDeclined', {}) {}

export const CheckoutError = S.Union([OutOfStock, CardDeclined])

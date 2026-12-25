import { Schema as S } from 'effect'

export class Empty extends S.TaggedClass<Empty>()('Empty', {}) {}
export class Stocked extends S.TaggedClass<Stocked>()('Stocked', { count: S.Number }) {}
export class Held extends S.TaggedClass<Held>()('Held', { count: S.Number }) {}

export const Shelf = S.Union([Empty, Stocked, Held])
export type Shelf = typeof Shelf.Type

/** @internal */
export type Widened<A = unknown> = A

/** @internal */
export type IsAny<T> = 0 extends 1 & T ? true : false

/** @internal */
export type TagOfFacts<Facts> = Facts extends Readonly<Record<'_tag', infer Tag extends string>> ? Tag : never

/// <reference types="vitest/importMeta" />
import { Result, Schema } from 'effect'

export type ConsList<A> =
  | { readonly $: 'Nil' }
  | { readonly $: 'Con'; readonly head: A; readonly tail: ConsList<A> }

const unwind = <I>(node: ConsList<I>): ReadonlyArray<I> => {
  const output: Array<I> = []
  let cursor: ConsList<I> = node
  while (cursor.$ === 'Con') {
    output.push(cursor.head)
    cursor = cursor.tail
  }
  return output
}

const toCons = <A>(items: ReadonlyArray<A>): ConsList<A> =>
  items.reduceRight<ConsList<A>>((tail, head) => ({ $: 'Con', head, tail }), { $: 'Nil' })

export interface ListFromBendOptions<A, I> {
  readonly item: Schema.Codec<A, I>
  readonly cap: number
}

export const listFromBend = <A, I>(options: ListFromBendOptions<A, I>) => {
  const items = Schema.Array(options.item).pipe(Schema.check(Schema.isMaxLength(options.cap)))
  return {
    fromWire: (wire: ConsList<I>) => Schema.decodeUnknownResult(items)(unwind(wire)),
    toWire: (values: ReadonlyArray<A>) => Result.map(Schema.encodeResult(items)(values), toCons),
  }
}

export const listUnwind = unwind
export const listCons = toCons

export interface StringFromBendOptions {
  readonly cap: number
}

export const stringFromBend = (options: StringFromBendOptions): Schema.Codec<string, string> =>
  Schema.String.pipe(Schema.check(Schema.isMaxCodePoints(options.cap)))

export type BendResult<E, A> =
  | { readonly $: 'Fail'; readonly error: E }
  | { readonly $: 'Done'; readonly value: A }

export const bendResultFromWire = <E, A>(wire: BendResult<E, A>): Result.Result<A, E> =>
  wire.$ === 'Fail' ? Result.fail(wire.error) : Result.succeed(wire.value)

export const bendResultToWire = <E, A>(result: Result.Result<A, E>): BendResult<E, A> =>
  Result.isFailure(result)
    ? { $: 'Fail', error: result.failure }
    : { $: 'Done', value: result.success }

const fitsList = (n: number): boolean =>
  Result.isSuccess(
    listFromBend({ item: Schema.Finite, cap: 8 }).fromWire(listCons(Array.from({ length: n }, () => 1))),
  )

const fitsString = (n: number): boolean =>
  Result.isSuccess(Schema.decodeResult(stringFromBend({ cap: 64 }))('a'.repeat(n)))

if (import.meta.vitest !== void 0) {
  const { it } = await import('@systemfsoftware/vitest')
  const ListLength = Schema.Int.pipe(Schema.check(Schema.isBetween({ minimum: 0, maximum: 11 })))
  const StringLength = Schema.Int.pipe(Schema.check(Schema.isBetween({ minimum: 0, maximum: 99 })))

  it.prop(
    '∀n_ListLength_=WithinCap',
    { of: [ListLength], subject: fitsList },
    (fits, [n]) => fits(n) === (n <= 8),
  )

  it.prop(
    '∀n_StringLength_=WithinCap',
    { of: [StringLength], subject: fitsString },
    (fits, [n]) => fits(n) === (n <= 64),
  )
}

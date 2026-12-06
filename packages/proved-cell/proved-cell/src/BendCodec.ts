import { Arbitrary, Equal, Result, Schema } from 'effect'
import * as Boundary from './Boundary.schema.js'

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

const u32ListFromWire = (cap: number) => (wire: ConsList<number>) =>
  listFromBend({ item: Boundary.U32, cap }).fromWire(wire)

const u32ListToWire = (cap: number) => (items: ReadonlyArray<Boundary.U32>) =>
  listFromBend({ item: Boundary.U32, cap }).toWire(items)

const itemsOf = <A, E, I>(
  from: (wire: ConsList<I>) => Result.Result<ReadonlyArray<A>, E>,
  wire: ConsList<I>,
) => {
  const decoded = from(wire)
  return Result.isSuccess(decoded) ? decoded.success : []
}

const u32ListDecodeReencode = (cap: number, wire: ConsList<number>) =>
  Result.andThen(u32ListFromWire(cap)(wire), (values) => u32ListToWire(cap)(values))

const sameItems = (left: ReadonlyArray<number>, right: ReadonlyArray<number>) =>
  left.length === right.length && left.every((value, index) => value === right[index])

export interface StringFromBendOptions {
  readonly cap: number
}

export const stringFromBend = (options: StringFromBendOptions): Schema.Codec<string, string> =>
  Schema.String.pipe(Schema.check(Schema.isMaxLength(options.cap)))

export type BendResult<E, A> =
  | { readonly $: 'Fail'; readonly error: E }
  | { readonly $: 'Done'; readonly value: A }

export const bendResultFromWire = <E, A>(wire: BendResult<E, A>): Result.Result<A, E> =>
  wire.$ === 'Fail' ? Result.fail(wire.error) : Result.succeed(wire.value)

export const bendResultToWire = <E, A>(result: Result.Result<A, E>): BendResult<E, A> =>
  Result.isFailure(result)
    ? { $: 'Fail', error: result.failure }
    : { $: 'Done', value: result.success }

if (import.meta.vitest !== void 0) {
  const { it } = await import('@systemfsoftware/vitest')

  const WireWord = Schema.Int.pipe(Schema.check(Schema.isBetween({ minimum: 0, maximum: 4_294_967_295 })))
  const NonZeroCap = Schema.Int.pipe(Schema.check(Schema.isBetween({ minimum: 1, maximum: 8 })))

  const HeadS = Schema.Struct({ head: WireWord })
  const wireWord = Arbitrary.map(Arbitrary.schema(HeadS), (drawn) => drawn.head)
  const wireArb = (minLength: number, maxLength: number) =>
    Arbitrary.map(
      Arbitrary.array(wireWord, { minLength, maxLength }),
      (items) => toCons(items),
    )

  it.prop(
    '∀w_WithinCap_=Items',
    { of: [wireArb(1, 8)], subject: (wire: ConsList<number>) => u32ListFromWire(8)(wire) },
    (from, [wire]) => {
      const out = from(wire)
      return Result.isSuccess(out) && sameItems(out.success, unwind(wire))
    },
  )

  it.prop(
    '∀w_ReEncode_=Items',
    { of: [wireArb(1, 8)], subject: (wire: ConsList<number>) => u32ListDecodeReencode(8, wire) },
    (roundTrip, [wire]) => {
      const out = roundTrip(wire)
      return Result.isSuccess(out) && sameItems(itemsOf(u32ListFromWire(8), out.success), unwind(wire))
    },
  )

  it.prop(
    '∀cap_OverCap_=Refused',
    {
      of: [Arbitrary.schema(Schema.Struct({ cap: NonZeroCap })), wireArb(9, 16)],
      subject: (drawn: { readonly cap: number }, wire: ConsList<number>) => u32ListFromWire(drawn.cap)(wire),
    },
    (from, [drawn, wire]) =>
      Result.isFailure(from(drawn, wire)) &&
      Equal.equals(from({ cap: 16 }, wire), Result.succeed(unwind(wire))),
  )
}

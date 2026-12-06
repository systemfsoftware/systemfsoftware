/// <reference types="vitest/importMeta" />
import { Arbitrary, Result, Schema, SchemaTransformation } from 'effect'

export const U32 = Schema.Int.pipe(
  Schema.check(Schema.isBetween({ minimum: 0, maximum: 4_294_967_295 })),
  Schema.brand('U32'),
)
export type U32 = typeof U32.Type

export const U64 = Schema.BigInt.pipe(
  Schema.check(Schema.isBetweenBigInt({ minimum: 0n, maximum: (1n << 64n) - 1n })),
  Schema.brand('U64'),
)
export type U64 = typeof U64.Type

export interface StampWire {
  readonly hi: number
  readonly lo: number
}

export const StampWire = Schema.Struct({
  hi: Schema.Int.pipe(Schema.check(Schema.isBetween({ minimum: 0, maximum: 4_294_967_295 }))),
  lo: Schema.Int.pipe(Schema.check(Schema.isBetween({ minimum: 0, maximum: 4_294_967_295 }))),
})

export const U64FromStamp = StampWire.pipe(
  Schema.decodeTo(
    U64,
    SchemaTransformation.transform({
      decode: (wire) => (BigInt(wire.hi) << 32n) | BigInt(wire.lo),
      encode: (value) => ({
        hi: Number((value >> 32n) & 0xffff_ffffn),
        lo: Number(value & 0xffff_ffffn),
      }),
    }),
  ),
)

const OverBoundStamp = Schema.Struct({
  hi: Schema.Int.pipe(Schema.check(Schema.isBetween({ minimum: 4_294_967_296, maximum: 8_589_934_591 }))),
  lo: Schema.Literal(0),
})

export const stampToU64 = (wire: StampWire) => Schema.decodeResult(U64FromStamp)(wire)

export const stampRoundTrip = (wire: StampWire) =>
  Result.andThen(stampToU64(wire), (value) => Schema.encodeResult(U64FromStamp)(value))

if (import.meta.vitest !== void 0) {
  const { it } = await import('@systemfsoftware/vitest')

  const wordsOf = (wire: StampWire) => (BigInt(wire.hi) << 32n) | BigInt(wire.lo)
  const sameWire = (out: StampWire, wire: StampWire) => out.hi === wire.hi && out.lo === wire.lo

  it.prop(
    '∀w_DecodeEncode_=w',
    { of: [Arbitrary.schema(StampWire)], subject: stampRoundTrip },
    (trip, [wire]) => {
      const out = trip(wire)
      return Result.isSuccess(out) && sameWire(out.success, wire)
    },
  )

  it.prop(
    '∀w_DecodedValue_=Words',
    { of: [Arbitrary.schema(StampWire)], subject: wordsOf },
    (words, [wire]) => {
      const out = stampToU64(wire)
      return Result.isSuccess(out) && out.success === words(wire)
    },
  )

  it.prop(
    '∀w_OverBoundWord_=Refused',
    { of: [Arbitrary.schema(OverBoundStamp)], subject: stampToU64 },
    (toU64, [wire]) => Result.isFailure(toU64(wire)) && Result.isSuccess(toU64({ hi: 1, lo: wire.lo })),
  )
}

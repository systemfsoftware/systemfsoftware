/// <reference types="vitest/importMeta" />
import { Result, Schema, SchemaTransformation } from 'effect'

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

export const stampToU64 = (wire: StampWire) => Schema.decodeResult(U64FromStamp)(wire)

/** The total inverse of {@link stampToU64}; every branded `U64` maps to two words. */
export const stampFromU64 = (value: U64): StampWire => ({
  hi: Number((value >> 32n) & 0xffff_ffffn),
  lo: Number(value & 0xffff_ffffn),
})

export const stampRoundTrip = (wire: StampWire) =>
  Result.andThen(stampToU64(wire), (value) => Schema.encodeResult(U64FromStamp)(value))

const sameStamp = (left: StampWire, right: StampWire): boolean => left.hi === right.hi && left.lo === right.lo

const fitsU32 = (n: number): boolean => Result.isSuccess(Schema.decodeResult(U32)(n))

if (import.meta.vitest !== void 0) {
  const { it } = await import('@systemfsoftware/vitest')

  it.prop(
    '∀wire_StampRoundTrip_=Wire',
    { of: [StampWire], subject: stampRoundTrip },
    (roundTrip, [wire]) => sameStamp(Result.getOrThrow(roundTrip(wire)), wire),
  )

  it.prop(
    '∀wire_StampToU64_=Word',
    { of: [StampWire], subject: stampToU64 },
    (toU64, [wire]) => Result.getOrThrow(toU64(wire)) === (BigInt(wire.hi) << 32n) + BigInt(wire.lo),
  )

  it.prop(
    '∀wire_StampToU64_=Inverse',
    { of: [StampWire], subject: stampToU64 },
    (toU64, [wire]) => sameStamp(stampFromU64(Result.getOrThrow(toU64(wire))), wire),
  )

  it.prop(
    '∀n_UnsignedRange_=InRange',
    { of: [Schema.Int], subject: fitsU32 },
    (fits, [n]) => fits(n) === (n >= 0 && n <= 4_294_967_295),
  )
}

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

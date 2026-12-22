import { it } from '@systemfsoftware/vitest'
import { Effect, Schema } from 'effect'
import { HexId } from '../tempo-trace.schema.js'

const Byte = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 255 }))
const SpanIdBytes = Schema.Tuple([Byte, Byte, Byte, Byte, Byte, Byte, Byte, Byte])

const codec = { decode: Schema.decodeEffect(HexId), encode: Schema.encodeEffect(HexId) }

it.effect.prop(
  '∀b_HexId_≡LowercaseHexOfTheWireBytes',
  { of: [SpanIdBytes], subject: codec },
  (subject, [bytes]) =>
    Effect.gen(function*() {
      const wire = btoa(String.fromCharCode(...bytes))
      const id = bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('')
      return (yield* subject.decode(wire)) === id && (yield* subject.encode(id)) === wire
    }),
)

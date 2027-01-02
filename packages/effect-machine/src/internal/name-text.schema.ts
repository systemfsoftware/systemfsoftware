import * as Schema from 'effect/Schema'
import * as SchemaTransformation from 'effect/SchemaTransformation'

const NameText = Schema.String.pipe(Schema.brand('NameText'))

/** @internal */
export type NameText = typeof NameText.Type

const SLASH = 0x5c

const code = (sign: string): number => sign.codePointAt(0) ?? 0

// Postgres refuses a zero, and half a surrogate pair is saved as the replacement sign, so two keys would become one.
const unsafe = (at: number): boolean => at === 0 || at === SLASH || (at >= 0xd800 && at <= 0xdfff)

/**
 * A key or an id as text that every database can hold, and that no other key turns into.
 *
 * @internal
 */
export const toNameText = (name: string): NameText =>
  NameText.make(
    Array.from(name, (sign) => unsafe(code(sign)) ? `\\u${code(sign).toString(16).padStart(4, '0')}` : sign).join(''),
  )

/** @internal */
export const fromNameText = (text: NameText): string =>
  text.replaceAll(/\\u([0-9a-f]{4})/g, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)))

/** @internal */
export const Name = Schema.String.pipe(
  Schema.brand('NameText'),
  Schema.decodeTo(Schema.String, SchemaTransformation.transform({ decode: fromNameText, encode: toNameText })),
)

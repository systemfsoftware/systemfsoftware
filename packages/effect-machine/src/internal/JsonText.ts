import type { Json } from 'effect/Schema'

type Container = ReadonlyArray<Json> | Readonly<Record<string, Json>>

const NAMED_ESCAPES: Readonly<Record<number, string>> = {
  8: '\\b',
  9: '\\t',
  10: '\\n',
  12: '\\f',
  13: '\\r',
  34: '\\"',
  92: '\\\\',
}

const codePointOf = (char: string): number => Number(char.codePointAt(0))

const isControl = (code: number): boolean => code < 0x20

const isSurrogate = (code: number): boolean => code >= 0xd800 && code <= 0xdfff

const needsUnicodeEscape = (code: number): boolean => isControl(code) || isSurrogate(code)

const unicodeEscape = (code: number): string => `\\u${code.toString(16).padStart(4, '0')}`

const unicodeOrChar = (char: string, code: number): string => needsUnicodeEscape(code) ? unicodeEscape(code) : char

const charText = (char: string): string => NAMED_ESCAPES[codePointOf(char)] ?? unicodeOrChar(char, codePointOf(char))

const jsonString = (value: string): string => `"${Array.from(value, charText).join('')}"`

const jsonNumber = (value: number): string => Number.isFinite(value) ? String(value) : 'null'

const jsonBoolean = (value: boolean): string => value ? 'true' : 'false'

const jsonBoolOrNull = (value: null | boolean): string => typeof value === 'boolean' ? jsonBoolean(value) : 'null'

const jsonOtherScalar = (value: null | number | boolean): string =>
  typeof value === 'number' ? jsonNumber(value) : jsonBoolOrNull(value)

const jsonScalar = (value: null | number | boolean | string): string =>
  typeof value === 'string' ? jsonString(value) : jsonOtherScalar(value)

const isContainer = (value: Json): value is Container => typeof value === 'object' && value !== null

const jsonArray = (value: ReadonlyArray<Json>): string => `[${value.map((entry) => jsonValue(entry)).join(',')}]`

const jsonObject = (value: Readonly<Record<string, Json>>): string =>
  `{${Object.entries(value).map(([key, entry]) => `${jsonString(key)}:${jsonValue(entry)}`).join(',')}}`

const isArray = (value: Container): value is ReadonlyArray<Json> => Array.isArray(value)

const jsonContainer = (value: Container): string => isArray(value) ? jsonArray(value) : jsonObject(value)

const jsonValue = (value: Json): string => isContainer(value) ? jsonContainer(value) : jsonScalar(value)

/** @internal */
export const jsonText = (value: Json): string => jsonValue(value)

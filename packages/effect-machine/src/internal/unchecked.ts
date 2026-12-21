import type { Schema } from 'effect'

type UnknownInput = Schema.Schema.Type<Schema.Unknown>

/** @internal */
export const isTrusted = <T>(_value: UnknownInput): _value is T => true

/** @internal */
export const unchecked = <T>(value: UnknownInput): T => {
  if (!isTrusted<T>(value)) throw new Error('unreachable')
  return value
}

import type { Schema } from 'effect'

export type RuntimeValue = object | string | number | boolean | bigint | symbol | null | undefined
export type UnknownInput = Schema.Schema.Type<Schema.Unknown>

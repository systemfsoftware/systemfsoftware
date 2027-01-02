import type * as Schema from 'effect/Schema'

/** @internal */
export const isList = (json: Schema.Json): json is ReadonlyArray<Schema.Json> => Array.isArray(json)

/** @internal */
export const isObject = (json: Schema.Json): json is Readonly<Record<string, Schema.Json>> =>
  typeof json === 'object' && json !== null && !Array.isArray(json)

/** @internal */
export const tagIn = (json: Schema.Json): string =>
  isObject(json) && typeof json['_tag'] === 'string' ? json['_tag'] : ''

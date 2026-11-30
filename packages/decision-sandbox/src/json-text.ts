import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'
import { JsonText } from './json-text.schema.js'

type Opaque<A = unknown> = A

export const jsonTextOf = (value: Opaque): string =>
  Result.match(Schema.encodeResult(JsonText)(value), {
    onFailure: () => 'unrenderable',
    onSuccess: (text) => text,
  })

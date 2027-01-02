import type * as Effect from 'effect/Effect'
import type * as Option from 'effect/Option'
import type * as Schema from 'effect/Schema'
import type { Tagged } from './TaggedData.js'

export const HandlingTypeId: unique symbol = Symbol.for('@systemfsoftware/effect-machine/Handling')

export interface RecordName {
  readonly record: string
  readonly key: string
}

export interface Row {
  readonly version: number
  readonly state: Schema.Json
}

export interface Write extends RecordName, Row {}

export type Read<Failure, Services> = (name: RecordName) => Effect.Effect<Option.Option<Row>, Failure, Services>

export type Answer =
  | { readonly _tag: 'Accepted'; readonly events: ReadonlyArray<Tagged> }
  | { readonly _tag: 'Refused'; readonly refusal: Tagged }

export interface Handled {
  readonly answer: Answer
  readonly writes: ReadonlyArray<Write>
}

export interface Handling<Failure, Services> {
  readonly answers: Schema.Codec<Answer, Schema.Json>
  readonly run: <ReadFailure, ReadServices>(
    read: Read<ReadFailure, ReadServices>,
  ) => Effect.Effect<Handled, Failure | ReadFailure, Services | ReadServices>
}

export type Handler<Failure, Services> = (command: Tagged) => Option.Option<Handling<Failure, Services>>

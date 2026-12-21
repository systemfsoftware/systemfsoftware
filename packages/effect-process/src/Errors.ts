import { Cause, Schema } from 'effect'

export class EffectFailure<E> extends Schema.TaggedError<EffectFailure<never>, { readonly brand: unique symbol }>(
  '@systemfsoftware/effect-process/Errors/EffectFailure',
)('EffectFailure', { cause: Schema.Unknown, message: Schema.String }) {
  declare readonly cause: Cause.Cause<E>
}

const isEffectFailure = Schema.is(EffectFailure)

export class ActorStoppedError extends Schema.TaggedError<ActorStoppedError, { readonly brand: unique symbol }>(
  '@systemfsoftware/effect-process/Errors/ActorStoppedError',
)('ActorStoppedError', {
  actorId: Schema.String,
  snapshot: Schema.Unknown,
  message: Schema.String,
}) {}

export type UnwrapEffectFailure<T> = T extends EffectFailure<infer E> ? E : T

export function causeFromError<E>(error: EffectFailure<E>): Cause.Cause<E>
export function causeFromError<E>(error: E): Cause.Cause<UnwrapEffectFailure<E>>
export function causeFromError<E>(error: E): Cause.Cause<E> {
  return isEffectFailure(error) ? error.cause : Cause.fail(error)
}

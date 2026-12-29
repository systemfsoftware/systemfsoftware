import * as S from 'effect/Schema'

import { DecisionOne } from './accept-tagged-command.js'

export class LoneDecision
  extends S.TaggedClass<LoneDecision, { readonly brand: unique symbol }>()('LoneDecision', {})
{}

export class DecisionError extends S.TaggedError<DecisionError, { readonly brand: unique symbol }>()('DecisionError', {
  why: S.String,
}) {}

export const SingleEventList = S.Array(DecisionOne)

export const ErrorClassDecision = S.Union([LoneDecision, DecisionError])

export const ErrorClassEventList = S.Array(S.Union([DecisionOne, DecisionError]))

export const LoneErrorEventList = S.Array(DecisionError)

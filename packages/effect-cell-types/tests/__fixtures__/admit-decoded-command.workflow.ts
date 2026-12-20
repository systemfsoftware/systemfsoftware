import { Workflow } from '@systemfsoftware/effect-cell-types'
import * as Match from 'effect/Match'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

export class Decoded extends S.Class<Decoded, { readonly brand: unique symbol }>('Decoded')({
  length: S.Int,
}) {
  static readonly [Workflow.InstrumentationBrand] = { length: 'tests.decoded.length' } as const
}

const DecisionTypeId: unique symbol = Symbol.for('@systemfsoftware/effect-cell-types/tests/InterpreterDecide')
type DecisionTypeId = typeof DecisionTypeId

export class Admitted extends S.TaggedClass<Admitted, { readonly brand: unique symbol }>()('Admitted', {
  length: S.Finite,
}) {
  readonly [DecisionTypeId] = DecisionTypeId
  static readonly [Workflow.InstrumentationBrand] = { length: 'tests.admitted.length' } as const
}

export class Rejected extends S.TaggedClass<Rejected, { readonly brand: unique symbol }>()('Rejected', {
  why: S.String,
}) {
  readonly [DecisionTypeId] = DecisionTypeId
}

export class Malformed extends S.TaggedError<Malformed, { readonly brand: unique symbol }>()('Malformed', {
  length: S.Int,
}) {
  readonly [DecisionTypeId] = DecisionTypeId
}

export class InfraCrashError
  extends S.TaggedError<InfraCrashError, { readonly brand: unique symbol }>()('InfraCrashError', {
    message: S.String,
  })
{}

export const AdmissionDecision = S.Union([Admitted, Rejected])

export const admitDecodedCommand = Workflow.make({
  command: Decoded,
  decision: AdmissionDecision,
  error: Malformed,
  decide: (decoded: Decoded): Result.Result<Admitted | Rejected, Malformed> =>
    Match.value(decoded.length < 0).pipe(
      Match.when(true, () => Result.fail(Malformed.make({ length: decoded.length }))),
      Match.when(false, () =>
        Match.value(decoded.length > 3).pipe(
          Match.when(true, () => Result.succeed(Admitted.make({ length: decoded.length }))),
          Match.when(false, () => Result.succeed(Rejected.make({ why: 'too short' }))),
          Match.exhaustive,
        )),
      Match.exhaustive,
    ),
})

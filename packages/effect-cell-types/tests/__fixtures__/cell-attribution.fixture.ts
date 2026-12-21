import { Sandwich, Workflow } from '@systemfsoftware/effect-cell-types'
import { pipe } from 'effect'
import * as Effect from 'effect/Effect'
import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'

export class Connected extends Schema.TaggedClass<Connected, { readonly brand: unique symbol }>()('Connected', {}) {}
export class Absent extends Schema.TaggedClass<Absent, { readonly brand: unique symbol }>()('Absent', {}) {}
export const Evidence = Schema.Union([Connected, Absent])
export type Evidence = typeof Evidence.Type

export class AttributedCommand
  extends Schema.TaggedClass<AttributedCommand, { readonly brand: unique symbol }>()('AttributedCommand', {
    evidence: Evidence,
    length: Schema.Int,
    secret: Schema.Int,
  })
{
  static readonly [Workflow.InstrumentationBrand] = { length: 'tests.cell.length' } as const
}

const VerdictTypeId: unique symbol = Symbol.for('@systemfsoftware/effect-cell-types/tests/cell-attribution/Verdict')
type VerdictTypeId = typeof VerdictTypeId

export class Admitted
  extends Schema.TaggedClass<Admitted, { readonly brand: unique symbol }>()('Admitted', { length: Schema.Int })
{
  readonly [VerdictTypeId] = VerdictTypeId
}

export class Refused
  extends Schema.TaggedClass<Refused, { readonly brand: unique symbol }>()('Refused', { why: Schema.String })
{
  readonly [VerdictTypeId] = VerdictTypeId
}

export const Verdict = Schema.Union([Admitted, Refused])

export class Malformed
  extends Schema.TaggedError<Malformed, { readonly brand: unique symbol }>()('Malformed', { length: Schema.Int })
{
  readonly [VerdictTypeId] = VerdictTypeId
}

const verdictOf = (length: number): Admitted | Refused =>
  length > 0 ? Admitted.make({ length }) : Refused.make({ why: 'empty' })

export const attributedWorkflow = Workflow.make({
  command: AttributedCommand,
  decision: Verdict,
  error: Malformed,
  decide: (command): Result.Result<Admitted | Refused, Malformed> => Result.succeed(verdictOf(command.length)),
})

export const attributionCell = pipe(
  Sandwich.named('tests.cell.attribution'),
  Sandwich.read((command: AttributedCommand) => Effect.succeed(command)),
  Sandwich.decide(attributedWorkflow, {
    Admitted: (decision) => Effect.succeed(decision.length),
    Refused: () => Effect.succeed(-1),
    Malformed: () => Effect.succeed(-2),
    CommandRejected: () => Effect.succeed(-3),
  }),
  Sandwich.write,
)

export const refusingWorkflow = Workflow.make({
  command: AttributedCommand,
  decision: Verdict,
  error: Malformed,
  decide: (command): Result.Result<Admitted | Refused, Malformed> =>
    Result.fail(Malformed.make({ length: command.length })),
})

export const refusingCell = pipe(
  Sandwich.named('tests.cell.refusing'),
  Sandwich.read((command: AttributedCommand) => Effect.succeed(command)),
  Sandwich.decide(refusingWorkflow, {
    Admitted: () => Effect.succeed(-1),
    Refused: () => Effect.succeed(-2),
    Malformed: (refusal) => Effect.succeed(refusal.length),
    CommandRejected: () => Effect.succeed(-3),
  }),
  Sandwich.write,
)

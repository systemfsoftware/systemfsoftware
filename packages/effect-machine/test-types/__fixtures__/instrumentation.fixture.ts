import { Workflow } from '@systemfsoftware/effect-machine'
import { Match } from 'effect'
import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'

const Family: unique symbol = Symbol.for('@systemfsoftware/effect-machine/test-types/Instrumentation/Family')
type Family = typeof Family

export class GoodCommand extends Schema.TaggedClass<GoodCommand, { readonly brand: unique symbol }>()('GoodCommand', {
  quantity: Schema.Int,
  note: Schema.String,
}) {
  static readonly [Workflow.InstrumentationBrand] = { quantity: 'app.test.quantity' } as const
}

export class BadCommandLabel
  extends Schema.TaggedClass<BadCommandLabel, { readonly brand: unique symbol }>()('BadCommandLabel', {
    quantity: Schema.Int,
  })
{
  static readonly [Workflow.InstrumentationBrand] = { missing: 'app.test.command.missing' } as const
}

export class BadCommandKey
  extends Schema.TaggedClass<BadCommandKey, { readonly brand: unique symbol }>()('BadCommandKey', {
    quantity: Schema.Int,
    note: Schema.String,
  })
{
  static readonly [Workflow.InstrumentationBrand] = { quantity: 'Quantity' } as const
}

export class GoodOutcome extends Schema.TaggedClass<GoodOutcome, { readonly brand: unique symbol }>()('GoodOutcome', {
  quantity: Schema.Int,
}) {
  readonly [Family] = Family
  static readonly [Workflow.InstrumentationBrand] = { quantity: 'app.test.outcome.quantity' } as const
}

export class OtherOutcome
  extends Schema.TaggedClass<OtherOutcome, { readonly brand: unique symbol }>()('OtherOutcome', {
    reason: Schema.String,
  })
{
  readonly [Family] = Family
}

export const GoodDecision = Schema.Union([GoodOutcome, OtherOutcome])

export class BadOutcomeLabel
  extends Schema.TaggedClass<BadOutcomeLabel, { readonly brand: unique symbol }>()('BadOutcomeLabel', {
    quantity: Schema.Int,
  })
{
  readonly [Family] = Family
  static readonly [Workflow.InstrumentationBrand] = { missing: 'app.test.outcome.missing' } as const
}

export const BadOutcomeDecision = Schema.Union([BadOutcomeLabel, OtherOutcome])

export class GoodRefusal extends Schema.TaggedError<GoodRefusal, { readonly brand: unique symbol }>()('GoodRefusal', {
  why: Schema.String,
}) {}

export class BadErrorLabel
  extends Schema.TaggedError<BadErrorLabel, { readonly brand: unique symbol }>()('BadErrorLabel', {
    why: Schema.String,
  })
{
  static readonly [Workflow.InstrumentationBrand] = { missing: 'app.test.error.missing' } as const
}

export const decideGoodCommand = (command: GoodCommand): Result.Result<GoodOutcome | OtherOutcome, GoodRefusal> =>
  Match.value(command.quantity > 0).pipe(
    Match.when(true, () => Result.succeed(GoodOutcome.make({ quantity: command.quantity }))),
    Match.when(false, () =>
      Match.value(command.quantity === 0).pipe(
        Match.when(true, () => Result.succeed(OtherOutcome.make({ reason: 'zero' }))),
        Match.when(false, () => Result.fail(GoodRefusal.make({ why: 'no stock' }))),
        Match.exhaustive,
      )),
    Match.exhaustive,
  )

export const decideBadCommand = (command: BadCommandLabel): Result.Result<GoodOutcome, GoodRefusal> =>
  Result.succeed(GoodOutcome.make({ quantity: command.quantity }))

export const decideBadCommandKey = (command: BadCommandKey): Result.Result<GoodOutcome, GoodRefusal> =>
  Result.succeed(GoodOutcome.make({ quantity: command.quantity }))

export const decideBadOutcome = (command: GoodCommand): Result.Result<BadOutcomeLabel | OtherOutcome, GoodRefusal> =>
  Result.succeed(BadOutcomeLabel.make({ quantity: command.quantity }))

export const decideBadError = (command: GoodCommand): Result.Result<GoodOutcome, BadErrorLabel> =>
  Result.succeed(GoodOutcome.make({ quantity: command.quantity }))

export const LabelledList = Schema.Array(GoodDecision)
export const LabelledNonEmptyList = Schema.NonEmptyArray(GoodDecision)
export const LabelledMutableList = GoodDecision.pipe(Schema.Array, Schema.mutable)
export const LabelledTuple = Schema.Tuple([GoodOutcome, OtherOutcome])
export const UnlabelledList = Schema.Array(OtherOutcome)

export const decideLabelledList = (
  command: GoodCommand,
): Result.Result<ReadonlyArray<GoodOutcome | OtherOutcome>, GoodRefusal> =>
  Result.succeed([GoodOutcome.make({ quantity: command.quantity })])

export const decideLabelledNonEmptyList = (
  command: GoodCommand,
): Result.Result<readonly [GoodOutcome | OtherOutcome, ...Array<GoodOutcome | OtherOutcome>], GoodRefusal> =>
  Result.succeed([GoodOutcome.make({ quantity: command.quantity })])

export const decideLabelledMutableList = (
  command: GoodCommand,
): Result.Result<Array<GoodOutcome | OtherOutcome>, GoodRefusal> =>
  Result.succeed([GoodOutcome.make({ quantity: command.quantity })])

export const decideLabelledTuple = (
  command: GoodCommand,
): Result.Result<readonly [GoodOutcome, OtherOutcome], GoodRefusal> =>
  Result.succeed([GoodOutcome.make({ quantity: command.quantity }), OtherOutcome.make({ reason: command.note })])

export const decideUnlabelledList = (command: GoodCommand): Result.Result<ReadonlyArray<OtherOutcome>, GoodRefusal> =>
  Result.succeed([OtherOutcome.make({ reason: command.note })])

export const goodInstrumentedWorkflow = Workflow.make({
  name: 'test.good_instrumented',
  command: GoodCommand,
  decision: GoodDecision,
  error: GoodRefusal,
  decide: decideGoodCommand,
})

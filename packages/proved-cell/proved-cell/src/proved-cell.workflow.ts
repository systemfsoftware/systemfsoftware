import { Workflow } from '@systemfsoftware/effect-cell-types'
import { Arbitrary, Equal, Option, Result, Schema } from 'effect'
import * as Boundary from './Boundary.schema.js'

class Submit extends Schema.Class<Submit, { readonly brand: unique symbol }>('Submit')({
  amount: Boundary.U32,
}) {
  static readonly [Workflow.InstrumentationBrand] = { amount: 'tests.proved.amount' } as const
}

const Approved = Schema.TaggedStruct('Approved', { total: Boundary.U32 })
const CellError = Schema.TaggedStruct('CellError', { why: Schema.String })

const HALF_WORD = 0x7fff_ffff

const decideCore = (command: Submit): Result.Result<typeof Approved.Type, typeof CellError.Type> => {
  const approved: typeof Approved.Type = { _tag: 'Approved', total: command.amount }
  return Result.fromOption(
    Option.filter(Option.some(approved), () => command.amount <= HALF_WORD),
    () => ({ _tag: 'CellError', why: 'amount above half-word' }),
  )
}

export interface ProvedCellOptions<
  Command extends Workflow.InstrumentedCommandSchema,
  Decision extends Workflow.DecisionSchema,
  Error extends Workflow.DecisionSchema,
> {
  readonly command: Command & Workflow.CheckCommandClass<Command>
  readonly decision: Decision
  readonly error: Error
  readonly core: (command: Command['Type']) => Result.Result<Decision['Type'], Error['Type']>
}

export const provedCell = <
  Command extends Workflow.InstrumentedCommandSchema,
  Decision extends Workflow.DecisionSchema,
  Error extends Workflow.DecisionSchema,
>(
  options: ProvedCellOptions<Command, Decision, Error>,
): Workflow.MadeWorkflow<Command, Decision, Error> =>
  Workflow.make<Command, Decision, Error>({
    command: options.command,
    decision: options.decision,
    error: options.error,
    decide: (command) => options.core(command),
  })

const provedSubmit = provedCell({
  command: Submit,
  decision: Approved,
  error: CellError,
  core: decideCore,
})

const decisionTagOf = (command: Submit) =>
  Result.match(provedSubmit(command), {
    onSuccess: (decision) => decision._tag,
    onFailure: (failure) => failure._tag,
  })

const submitFor = (drawn: { readonly amount: Boundary.U32 }) => provedSubmit(new Submit({ amount: drawn.amount }))

const totalOfDecision = (decision: typeof Approved.Type) => decision.total

const approvedTotalFor = (drawn: { readonly amount: Boundary.U32 }) => Result.map(submitFor(drawn), totalOfDecision)

if (import.meta.vitest !== void 0) {
  const { it } = await import('@systemfsoftware/vitest')

  const Amount = Schema.Struct({ amount: Boundary.U32 })
  const ApproveAmount = Schema.Struct({
    amount: Schema.Int.pipe(
      Schema.check(Schema.isBetween({ minimum: 0, maximum: HALF_WORD })),
      Schema.brand('U32'),
    ),
  })

  it.prop(
    '∀c_Decide_=Model',
    {
      of: [Arbitrary.schema(Amount)],
      subject: submitFor,
      cover: {
        approved: [(drawn: { readonly amount: Boundary.U32 }) => drawn.amount <= HALF_WORD, 0.05],
        refused: [(drawn: { readonly amount: Boundary.U32 }) => drawn.amount > HALF_WORD, 0.05],
      },
    },
    (decided, [drawn]) => Result.isSuccess(decided(drawn)) === (drawn.amount <= HALF_WORD),
  )

  it.prop(
    '∀c_DecisionTag_=Model',
    {
      of: [Arbitrary.schema(Amount)],
      subject: decisionTagOf,
      cover: {
        approved: [(drawn: { readonly amount: Boundary.U32 }) => drawn.amount <= HALF_WORD, 0.05],
        refused: [(drawn: { readonly amount: Boundary.U32 }) => drawn.amount > HALF_WORD, 0.05],
      },
    },
    (tagOf, [drawn]) =>
      tagOf(new Submit({ amount: drawn.amount })) ===
        ['CellError', 'Approved'][Number(drawn.amount <= HALF_WORD)],
  )

  it.prop(
    '∀c_Total_=Amount',
    {
      of: [Arbitrary.schema(ApproveAmount)],
      subject: approvedTotalFor,
      cover: {
        approved: [(drawn: { readonly amount: Boundary.U32 }) => drawn.amount <= HALF_WORD, 0.05],
      },
    },
    (decided, [drawn]) => Equal.equals(decided(drawn), Result.succeed(drawn.amount)),
  )
}

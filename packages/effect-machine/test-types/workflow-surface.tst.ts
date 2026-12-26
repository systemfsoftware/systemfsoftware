import { Workflow } from '@systemfsoftware/effect-machine'
import * as Data from 'effect/Data'
import * as Effect from 'effect/Effect'
import * as Result from 'effect/Result'
import { describe, expect, it } from 'tstyche'

type Reserve = { readonly sku: string; readonly quantity: number }

type Stock = Data.TaggedEnum<{
  Reserved: { readonly quantity: number }
  Backordered: { readonly short: number }
}>
const { Reserved, Backordered } = Data.taggedEnum<Stock>()

class Refused extends Data.TaggedError('Refused')<{ readonly why: string }> {}

interface Untagged {
  readonly value: number
}

interface WideTag {
  readonly _tag: string
}

type IndexedTag = Readonly<Record<string, 'Fail'>>

type OnlyReserved = Data.TaggedEnum.Value<Stock, 'Reserved'>
type Top<A = unknown> = A

const reserve = Workflow.make<Reserve, Stock, Refused>({
  name: 'stock.reserve',
  labels: {
    command: { sku: 'app.stock.sku' },
    decision: { Reserved: { quantity: 'app.stock.reserved' } },
    error: { Refused: { why: 'app.stock.refusal' } },
  },
  decide: ({ quantity }) => {
    if (quantity < 0) return Result.fail(new Refused({ why: 'negative' }))
    return Result.succeed(quantity > 10 ? Backordered({ short: quantity - 10 }) : Reserved({ quantity }))
  },
})

const reserved = () => Result.succeed(Reserved({ quantity: 1 }))

describe('a decision made from plain types', () => {
  it('Should_KeepEveryChannel_When_TheTypesAreStated', () => {
    expect(reserve.decide({ sku: 'a', quantity: 1 })).type.toBe<Result.Result<Stock, Refused>>()
    expect(Workflow.decide(reserve, { sku: 'a', quantity: 1 })).type.toBe<Effect.Effect<Stock, Refused>>()
  })

  it('Should_KeepEveryChannel_When_TheReturnTypeIsAnnotated', () => {
    const annotated = Workflow.make({
      name: 'stock.annotated',
      decide: (_command: Reserve): Result.Result<Stock, Refused> => reserved(),
    })
    expect(annotated).type.toBe<Workflow.Workflow<Reserve, Stock, Refused>>()
  })

  it('Should_RefuseACommand_When_ItIsNotTheWorkflowsCommand', () => {
    expect(Workflow.decide).type.not.toBeCallableWith(reserve, { sku: 1, quantity: 1 })
  })

  it('Should_RefuseTheDecision_When_TheNameIsMissing', () => {
    expect(Workflow.make<Reserve, Stock>).type.not.toBeCallableWith({ decide: reserved })
  })

  it('Should_RefuseADecider_When_ItAnswersOutsideItsChannels', () => {
    expect(Workflow.make<Reserve, Stock, Refused>).type.toBeCallableWith({ name: 'x', decide: reserved })
    expect(Workflow.make<Reserve, Stock, Refused>).type.not.toBeCallableWith({
      name: 'x',
      decide: () => Result.succeed({ _tag: 'Lost' }),
    })
    expect(Workflow.make<Reserve, Stock>).type.not.toBeCallableWith({
      name: 'x',
      decide: () => Result.fail(new Refused({ why: 'x' })),
    })
    expect(Workflow.make<Reserve, Stock, Refused>).type.not.toBeCallableWith({
      name: 'x',
      decide: () => Promise.resolve(reserved()),
    })
  })
})

describe('the outcomes a decision may have', () => {
  it('Should_AcceptTheOutcomes_When_ACallerHasSomethingToTellApart', () => {
    expect<Workflow.Inhabited<Stock, never>>().type.toBe<Top>()
    expect<Workflow.Inhabited<OnlyReserved, Refused>>().type.toBe<Top>()
    expect<Workflow.Inhabited<ReadonlyArray<OnlyReserved>, never>>().type.toBe<Top>()
  })

  it('Should_RefuseTheOutcomes_When_OnlyOneThingCanHappen', () => {
    expect<Workflow.Inhabited<OnlyReserved, never>>().type.toBe<Workflow.SingleVariantDecision>()
    expect<Workflow.Inhabited<never, Refused>>().type.toBe<Workflow.UninhabitedDecision>()
  })

  it('Should_RefuseTheOutcomes_When_OneCarriesNoLiteralTag', () => {
    expect<Workflow.Inhabited<boolean, never>>().type.toBe<Workflow.UntaggedDecision>()
    expect<Workflow.Inhabited<Stock | Untagged, Refused>>().type.toBe<Workflow.UntaggedDecision>()
    expect<Workflow.Inhabited<Stock | WideTag, Refused>>().type.toBe<Workflow.UntaggedDecision>()
    expect<Workflow.Inhabited<Stock | IndexedTag, Refused>>().type.toBe<Workflow.UntaggedDecision>()
    expect<Workflow.Inhabited<ReadonlyArray<Untagged>, never>>().type.toBe<Workflow.UntaggedDecision>()
  })

  it('Should_RefuseTheOutcomes_When_OneIsAnError', () => {
    expect<Workflow.Inhabited<Stock | Refused, never>>().type.toBe<Workflow.ErrorClassDecision>()
    expect<Workflow.Inhabited<ReadonlyArray<Refused>, never>>().type.toBe<Workflow.ErrorClassDecision>()
  })

  it('Should_RefuseTheErrors_When_OneCarriesNoLiteralTag', () => {
    expect<Workflow.Inhabited<Stock, Untagged>>().type.toBe<Workflow.UntaggedError>()
    expect<Workflow.Inhabited<Stock, Refused | WideTag>>().type.toBe<Workflow.UntaggedError>()
  })
})

describe('the labels a decision records', () => {
  it('Should_RefuseALabel_When_ItNamesNoFieldOfItsValue', () => {
    expect(Workflow.make<Reserve, Stock, Refused>).type.not.toBeCallableWith({
      name: 'x',
      labels: { command: { missing: 'app.x' } },
      decide: reserved,
    })
    expect(Workflow.make<Reserve, Stock, Refused>).type.not.toBeCallableWith({
      name: 'x',
      labels: { decision: { Reserved: { short: 'app.x' } } },
      decide: reserved,
    })
    expect(Workflow.make<Reserve, Stock, Refused>).type.not.toBeCallableWith({
      name: 'x',
      labels: { error: { Refused: { missing: 'app.x' } } },
      decide: reserved,
    })
  })

  it('Should_RefuseALabel_When_ItNamesNoOutcome', () => {
    expect(Workflow.make<Reserve, Stock, Refused>).type.not.toBeCallableWith({
      name: 'x',
      labels: { decision: { Missing: { quantity: 'app.x' } } },
      decide: reserved,
    })
  })

  it('Should_RefuseALabel_When_TheAnswerIsAList', () => {
    expect(Workflow.make<Reserve, ReadonlyArray<Stock>>).type.toBeCallableWith({
      name: 'x',
      labels: { command: { sku: 'app.x' } },
      decide: () => Result.succeed([]),
    })
    expect(Workflow.make<Reserve, ReadonlyArray<Stock>>).type.not.toBeCallableWith({
      name: 'x',
      labels: { decision: { Reserved: { quantity: 'app.x' } } },
      decide: () => Result.succeed([]),
    })
  })
})

describe('the brand only make mints', () => {
  it('Should_RefuseADecision_When_MakeDidNotMintIt', () => {
    const replaced = { ...reserve, decide: (_command: Reserve): Result.Result<Stock, Refused> => reserved() }
    expect(reserve).type.toBeAssignableTo<Workflow.Workflow<Reserve, Stock, Refused>>()
    expect(replaced).type.not.toBeAssignableTo<Workflow.Workflow<Reserve, Stock, Refused>>()
    expect(reserve).type.not.toBeAssignableTo<(command: Reserve) => Result.Result<Stock, Refused>>()
  })
})

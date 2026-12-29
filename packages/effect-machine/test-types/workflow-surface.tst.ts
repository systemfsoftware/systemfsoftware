import { Workflow } from '@systemfsoftware/effect-machine'
import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'
import { describe, expect, it } from 'tstyche'

import { acceptTaggedCommand, Decision, DecisionOne, DecisionTwo, TaggedCmd } from './samples/accept-tagged-command.js'
import {
  AdmissionDecision,
  admitDecodedCommand,
  Admitted,
  Decoded,
  Malformed,
  Rejected,
} from './samples/admit-decoded-command.js'
import { CommandRefused, StructCmd, UntaggedEventList } from './samples/Command.fixture.js'
import {
  DecisionError,
  ErrorClassDecision,
  ErrorClassEventList,
  LoneDecision,
  LoneErrorEventList,
  SingleEventList,
} from './samples/Decision.fixture.js'
import { refuseWidenedCommand, WidenedOne, WidenedTwo } from './samples/refuse-widened-command.js'

type Top<A = unknown> = A
type DecisionVariants = DecisionOne | DecisionTwo

class EmptyA extends Schema.TaggedClass<EmptyA, { readonly brand: unique symbol }>()('EmptyA', {}) {}
class EmptyB extends Schema.TaggedClass<EmptyB, { readonly brand: unique symbol }>()('EmptyB', {}) {}
class CarriesAmount extends Schema.TaggedClass<CarriesAmount, { readonly brand: unique symbol }>()('CarriesAmount', {
  amount: Schema.Int,
}) {}

const TwoEmpties = Schema.Union([EmptyA, EmptyB])
const OneEmpty = Schema.Union([EmptyA, CarriesAmount])
const ThreeOutcomes = Schema.Union([EmptyA, EmptyB, CarriesAmount])

const StructA = Schema.TaggedStruct('StructA', { n: Schema.Int })
const StructB = Schema.TaggedStruct('StructB', { s: Schema.String })
const StructPair = Schema.Union([StructA, StructB])

interface BrandOnlyEmpty {
  readonly _tag: 'BrandOnlyEmpty'
  readonly [OutcomeSymbolBrand]: symbol
}
declare const OutcomeSymbolBrand: unique symbol

interface BrandOnlyFilled {
  readonly _tag: 'BrandOnlyFilled'
  readonly value: number
}

declare const decideTwoEmpties: (command: TaggedCmd) => Result.Result<Schema.Schema.Type<typeof TwoEmpties>, never>
declare const decideOneEmpty: (command: TaggedCmd) => Result.Result<Schema.Schema.Type<typeof OneEmpty>, never>
declare const decideThree: (command: TaggedCmd) => Result.Result<Schema.Schema.Type<typeof ThreeOutcomes>, never>
declare const decideTwoEmptiesFailing: (
  command: TaggedCmd,
) => Result.Result<Schema.Schema.Type<typeof TwoEmpties>, DecisionError>
declare const decideStructPair: (command: TaggedCmd) => Result.Result<Schema.Schema.Type<typeof StructPair>, never>
declare const decideEmptyListPair: (
  command: TaggedCmd,
) => Result.Result<ReadonlyArray<Schema.Schema.Type<typeof TwoEmpties>>, never>

interface UntaggedMember {
  readonly value: number
}

interface WideTagMember {
  readonly _tag: string
  readonly value: number
}

type IndexedMember = Readonly<Record<string, 'Fail'>>

interface EncodingCommand extends Schema.Constraint {
  readonly fields: { readonly value: typeof Schema.Int }
  readonly identifier: string
  readonly Type: { readonly value: number }
  readonly DecodingServices: never
  readonly EncodingServices: 'EncodeCommand'
}

interface DecodingCommand extends Schema.Constraint {
  readonly fields: { readonly value: typeof Schema.Int }
  readonly identifier: string
  readonly Type: { readonly value: number }
  readonly DecodingServices: 'DecodeCommand'
}

class UnlabelledCmd extends Schema.TaggedClass<UnlabelledCmd, { readonly brand: unique symbol }>()('UnlabelledCmd', {
  value: Schema.Int,
}) {}

const UnionCmd = Schema.Union([UnlabelledCmd, TaggedCmd])

declare const encodingCommand: EncodingCommand
declare const decodingCommand: DecodingCommand
declare const unbrandedDecision: {
  readonly decide: (command: TaggedCmd) => Result.Result<DecisionVariants, CommandRefused>
}

declare const decideOverTagged: (command: TaggedCmd) => Result.Result<DecisionVariants, CommandRefused>
declare const decideOverValue: (
  command: { readonly value: number },
) => Result.Result<DecisionVariants, CommandRefused>
declare const decideOverStruct: (
  command: Schema.Schema.Type<typeof StructCmd>,
) => Result.Result<DecisionVariants, CommandRefused>
declare const decidePromiseOverTagged: (command: TaggedCmd) => Promise<DecisionOne>
declare const decideNeverOverTagged: (command: TaggedCmd) => Result.Result<DecisionVariants, never>
declare const decideLoneOverTagged: (command: TaggedCmd) => Result.Result<LoneDecision, never>
declare const decideLoneWithErrorOverTagged: (command: TaggedCmd) => Result.Result<LoneDecision, DecisionError>
declare const decideBooleanOverTagged: (command: TaggedCmd) => Result.Result<boolean, never>
declare const decideUntaggedVariantOverTagged: (
  command: TaggedCmd,
) => Result.Result<DecisionOne | UntaggedMember, CommandRefused>
declare const decideSingleEventOverTagged: (command: TaggedCmd) => Result.Result<ReadonlyArray<DecisionOne>, never>
declare const decideUntaggedEventsOverTagged: (
  command: TaggedCmd,
) => Result.Result<ReadonlyArray<UntaggedMember>, never>
declare const decideUntaggedErrorOverTagged: (
  command: TaggedCmd,
) => Result.Result<DecisionVariants, UntaggedMember>
declare const decideWrongDecisionOverTagged: (
  command: TaggedCmd,
) => Result.Result<Admitted | Rejected, CommandRefused>
declare const decideWrongErrorOverTagged: (command: TaggedCmd) => Result.Result<DecisionVariants, DecisionError>
declare const decideAdmissionOverTagged: (
  command: TaggedCmd,
) => Result.Result<Admitted | Rejected, Malformed>
declare const decideErrorClassOverTagged: (
  command: TaggedCmd,
) => Result.Result<LoneDecision | DecisionError, CommandRefused>
declare const decideErrorClassOverTaggedNever: (
  command: TaggedCmd,
) => Result.Result<LoneDecision | DecisionError, never>
declare const decideErrorClassEventsOverTagged: (
  command: TaggedCmd,
) => Result.Result<ReadonlyArray<DecisionOne | DecisionError>, never>
declare const decideLoneErrorEventsOverTagged: (
  command: TaggedCmd,
) => Result.Result<ReadonlyArray<DecisionError>, never>

describe('the workflow the constructor publishes', () => {
  it('Should_BrandTheWorkflow_When_TheCommandDecisionErrorSchemasAreDeclared', () => {
    expect(acceptTaggedCommand.decide).type.toBeCallableWith(TaggedCmd.make({ value: 1 }))
    expect(acceptTaggedCommand.decide(TaggedCmd.make({ value: 1 }))).type.toBe<
      Result.Result<DecisionOne | DecisionTwo, CommandRefused>
    >()
  })

  it('Should_RefuseAPromiseDecider_When_TheReturnIsNotAResult', () => {
    expect<typeof Workflow.make>().type.toBeCallableWith({
      name: 'test.tagged_workflow',
      command: TaggedCmd,
      decision: Decision,
      error: CommandRefused,
      decide: decideOverTagged,
    })
    expect<typeof Workflow.make>().type.not.toBeCallableWith({
      name: 'test.tagged_workflow',
      command: TaggedCmd,
      decision: Decision,
      error: CommandRefused,
      decide: decidePromiseOverTagged,
    })
  })
})

describe('the commands the constructor accepts', () => {
  it('Should_RefuseAPlainStructCommand_When_ItIsNotAClass', () => {
    expect<typeof Workflow.make>().type.not.toBeCallableWith({
      name: 'test.struct_workflow',
      command: StructCmd,
      decision: Decision,
      error: CommandRefused,
      decide: decideOverStruct,
    })
  })

  it('Should_AcceptACommandClass_When_ItDeclaresNoLabels', () => {
    expect<typeof Workflow.make>().type.toBeCallableWith({
      name: 'test.unlabelled_workflow',
      command: UnlabelledCmd,
      decision: Decision,
      error: CommandRefused,
      decide: decideOverValue,
    })
  })

  it('Should_RefuseAUnionCommand_When_ItIsNotAClass', () => {
    expect<typeof Workflow.make>().type.not.toBeCallableWith({
      name: 'test.union_workflow',
      command: UnionCmd,
      decision: Decision,
      error: CommandRefused,
      decide: decideOverValue,
    })
  })
})

describe('the exclusive decision law the constructor enforces', () => {
  it('Should_AcceptASingleVariant_When_TheErrorChannelIsInhabited', () => {
    expect<typeof Workflow.make>().type.toBeCallableWith({
      name: 'test.tagged_workflow',
      command: TaggedCmd,
      decision: LoneDecision,
      error: DecisionError,
      decide: decideLoneWithErrorOverTagged,
    })
  })

  it('Should_RefuseASingleVariant_When_TheErrorChannelIsNever', () => {
    expect<typeof Workflow.make>().type.not.toBeCallableWith({
      name: 'test.tagged_workflow',
      command: TaggedCmd,
      decision: LoneDecision,
      error: Schema.Never,
      decide: decideLoneOverTagged,
    })
  })

  it('Should_AcceptTwoVariants_When_TheErrorChannelIsNever', () => {
    expect<typeof Workflow.make>().type.toBeCallableWith({
      name: 'test.tagged_workflow',
      command: TaggedCmd,
      decision: Decision,
      error: Schema.Never,
      decide: decideNeverOverTagged,
    })
  })

  it('Should_RefuseABareBooleanDecision_When_TheSchemaIsBoolean', () => {
    expect<typeof Workflow.make>().type.not.toBeCallableWith({
      name: 'test.tagged_workflow',
      command: TaggedCmd,
      decision: Schema.Boolean,
      error: Schema.Never,
      decide: decideBooleanOverTagged,
    })
  })

  it('Should_RefuseAnUntaggedVariant_When_TheUnionCarriesOne', () => {
    expect<typeof Workflow.make>().type.not.toBeCallableWith({
      name: 'test.tagged_workflow',
      command: TaggedCmd,
      decision: Decision,
      error: CommandRefused,
      decide: decideUntaggedVariantOverTagged,
    })
  })

  it('Should_RefuseAnErrorClass_When_TheDecisionUnionCarriesOne', () => {
    expect<typeof Workflow.make>().type.toBeCallableWith({
      name: 'test.tagged_workflow',
      command: TaggedCmd,
      decision: Decision,
      error: CommandRefused,
      decide: decideOverTagged,
    })
    expect<typeof Workflow.make>().type.not.toBeCallableWith({
      name: 'test.tagged_workflow',
      command: TaggedCmd,
      decision: ErrorClassDecision,
      error: CommandRefused,
      decide: decideErrorClassOverTagged,
    })
  })

  it('Should_RefuseAnErrorClass_When_TheErrorChannelIsNever', () => {
    expect<typeof Workflow.make>().type.toBeCallableWith({
      name: 'test.tagged_workflow',
      command: TaggedCmd,
      decision: Decision,
      error: Schema.Never,
      decide: decideNeverOverTagged,
    })
    expect<typeof Workflow.make>().type.not.toBeCallableWith({
      name: 'test.tagged_workflow',
      command: TaggedCmd,
      decision: ErrorClassDecision,
      error: Schema.Never,
      decide: decideErrorClassOverTaggedNever,
    })
  })
})

describe('the empty-outcome decision law the constructor enforces', () => {
  it('Should_RefuseTwoEmptyOutcomes_When_ErrorIsNever', () => {
    expect<Workflow.Inhabited<Schema.Schema.Type<typeof TwoEmpties>, never>>().type.toBe<Workflow.TwoEmptyOutcomes>()
    expect<typeof Workflow.make>().type.not.toBeCallableWith({
      name: 'test.empty_pair',
      command: TaggedCmd,
      decision: TwoEmpties,
      error: Schema.Never,
      decide: decideTwoEmpties,
    })
  })

  it('Should_RefuseOneEmptyOutcome_When_ErrorIsNever', () => {
    expect<Workflow.Inhabited<Schema.Schema.Type<typeof OneEmpty>, never>>().type.toBe<Workflow.OneEmptyOutcome>()
    expect<typeof Workflow.make>().type.not.toBeCallableWith({
      name: 'test.one_empty',
      command: TaggedCmd,
      decision: OneEmpty,
      error: Schema.Never,
      decide: decideOneEmpty,
    })
  })

  it('Should_IgnoreSymbolKeys_When_CountingOwnFields', () => {
    expect<Workflow.Inhabited<BrandOnlyEmpty | BrandOnlyFilled, never>>().type.toBe<Workflow.OneEmptyOutcome>()
  })

  it('Should_AcceptAListOfTaggedEvents_When_TheEventUnionHasEmptyMembers', () => {
    expect<Workflow.Inhabited<ReadonlyArray<Schema.Schema.Type<typeof TwoEmpties>>, never>>().type.toBe<Top>()
    expect<typeof Workflow.make>().type.toBeCallableWith({
      name: 'test.empty_list_pair',
      command: TaggedCmd,
      decision: Schema.Array(TwoEmpties),
      error: Schema.Never,
      decide: decideEmptyListPair,
    })
  })

  it('Should_AcceptThreeOutcomes_When_TwoOfThemAreEmpty', () => {
    expect<Workflow.Inhabited<Schema.Schema.Type<typeof ThreeOutcomes>, never>>().type.toBe<Top>()
    expect<typeof Workflow.make>().type.toBeCallableWith({
      name: 'test.three_outcomes',
      command: TaggedCmd,
      decision: ThreeOutcomes,
      error: Schema.Never,
      decide: decideThree,
    })
  })

  it('Should_AcceptTwoEmptyOutcomes_When_TheErrorChannelIsTyped', () => {
    expect<Workflow.Inhabited<Schema.Schema.Type<typeof TwoEmpties>, DecisionError>>().type.toBe<Top>()
    expect<typeof Workflow.make>().type.toBeCallableWith({
      name: 'test.typed_error_pair',
      command: TaggedCmd,
      decision: TwoEmpties,
      error: DecisionError,
      decide: decideTwoEmptiesFailing,
    })
  })

  it('Should_AcceptUnbrandedStructs_When_TwoVariantsCarryFields', () => {
    expect<Workflow.Inhabited<Schema.Schema.Type<typeof StructPair>, never>>().type.toBe<Top>()
    expect<typeof Workflow.make>().type.toBeCallableWith({
      name: 'test.struct_pair',
      command: TaggedCmd,
      decision: StructPair,
      error: Schema.Never,
      decide: decideStructPair,
    })
  })
})

describe('the event-list decision law the constructor enforces', () => {
  it('Should_AcceptASingleTaggedEvent_When_TheListCarriesOneVariant', () => {
    expect<typeof Workflow.make>().type.toBeCallableWith({
      name: 'test.tagged_workflow',
      command: TaggedCmd,
      decision: SingleEventList,
      error: Schema.Never,
      decide: decideSingleEventOverTagged,
    })
  })

  it('Should_AcceptAnEventList_When_TheElementsAreRealVariants', () => {
    expect<typeof Workflow.make>().type.toBeCallableWith({
      name: 'test.tagged_workflow',
      command: TaggedCmd,
      decision: Schema.Array(Decision),
      error: Schema.Never,
      decide: decideSingleEventOverTagged,
    })
  })

  it('Should_RefuseAnEventList_When_TheElementsCarryNoTag', () => {
    expect<typeof Workflow.make>().type.not.toBeCallableWith({
      name: 'test.tagged_workflow',
      command: TaggedCmd,
      decision: UntaggedEventList,
      error: Schema.Never,
      decide: decideUntaggedEventsOverTagged,
    })
  })

  it('Should_RefuseAnErrorClassEvent_When_TheElementUnionCarriesOne', () => {
    expect<typeof Workflow.make>().type.toBeCallableWith({
      name: 'test.tagged_workflow',
      command: TaggedCmd,
      decision: Schema.Array(Decision),
      error: Schema.Never,
      decide: decideSingleEventOverTagged,
    })
    expect<typeof Workflow.make>().type.not.toBeCallableWith({
      name: 'test.tagged_workflow',
      command: TaggedCmd,
      decision: ErrorClassEventList,
      error: Schema.Never,
      decide: decideErrorClassEventsOverTagged,
    })
  })

  it('Should_RefuseAnErrorClassEvent_When_TheListCarriesOneAlone', () => {
    expect<typeof Workflow.make>().type.toBeCallableWith({
      name: 'test.tagged_workflow',
      command: TaggedCmd,
      decision: SingleEventList,
      error: Schema.Never,
      decide: decideSingleEventOverTagged,
    })
    expect<typeof Workflow.make>().type.not.toBeCallableWith({
      name: 'test.tagged_workflow',
      command: TaggedCmd,
      decision: LoneErrorEventList,
      error: Schema.Never,
      decide: decideLoneErrorEventsOverTagged,
    })
  })
})

describe('the channels the declared schemas pin', () => {
  it('Should_RefuseADecider_When_ItsDecisionDisagreesWithTheSchema', () => {
    expect<typeof Workflow.make>().type.not.toBeCallableWith({
      name: 'test.tagged_workflow',
      command: TaggedCmd,
      decision: Decision,
      error: CommandRefused,
      decide: decideWrongDecisionOverTagged,
    })
  })

  it('Should_RefuseADecider_When_ItsErrorDisagreesWithTheSchema', () => {
    expect<typeof Workflow.make>().type.not.toBeCallableWith({
      name: 'test.tagged_workflow',
      command: TaggedCmd,
      decision: Decision,
      error: CommandRefused,
      decide: decideWrongErrorOverTagged,
    })
  })

  it('Should_RefuseAnUntaggedError_When_TheSchemaHasNoTag', () => {
    expect<typeof Workflow.make>().type.not.toBeCallableWith({
      name: 'test.tagged_workflow',
      command: TaggedCmd,
      decision: Decision,
      error: StructCmd,
      decide: decideUntaggedErrorOverTagged,
    })
  })

  it('Should_AcceptTheAdmissionPair_When_BothSchemasMatchTheDecider', () => {
    expect<typeof Workflow.make>().type.toBeCallableWith({
      name: 'test.tagged_workflow',
      command: TaggedCmd,
      decision: AdmissionDecision,
      error: Malformed,
      decide: decideAdmissionOverTagged,
    })
  })
})

describe('the command channel the widened decider keeps', () => {
  it('Should_KeepTheClassCommand_When_TheDeciderWidensItsParameter', () => {
    expect(refuseWidenedCommand.decide).type.toBeCallableWith(TaggedCmd.make({ value: 1 }))
    expect(refuseWidenedCommand.decide).type.not.toBeCallableWith({ _tag: 'AnotherCmd', value: 1 })
  })

  it('Should_PublishTheWidenedDecision_When_TheCommandChannelStaysTheClass', () => {
    expect(refuseWidenedCommand.decide(TaggedCmd.make({ value: 1 }))).type.toBe<
      Result.Result<WidenedOne | WidenedTwo, CommandRefused>
    >()
  })
})

describe('the decision-shape markers as measured', () => {
  it('Should_AcceptTheMarker_When_TheGenuineTaggedClassVariantsAreDeclared', () => {
    expect<Workflow.Inhabited<DecisionVariants, CommandRefused>>().type.toBe<Top>()
  })

  it('Should_RefuseTheMarker_When_TheDecisionCarriesAnUntaggedVariant', () => {
    expect<Workflow.Inhabited<DecisionOne | UntaggedMember, CommandRefused>>().type.toBe<
      Workflow.UntaggedDecision
    >()
  })

  it('Should_RefuseTheMarker_When_TheDecisionIsABareBoolean', () => {
    expect<Workflow.Inhabited<boolean, never>>().type.toBe<Workflow.UntaggedDecision>()
  })

  it('Should_RefuseTheMarker_When_TheSingleVariantDecidesAlone', () => {
    expect<Workflow.Inhabited<LoneDecision, never>>().type.toBe<Workflow.SingleVariantDecision>()
  })

  it('Should_AcceptTheMarker_When_TheSingleVariantFailsWithATaggedError', () => {
    expect<Workflow.Inhabited<LoneDecision, DecisionError>>().type.toBe<Top>()
  })

  it('Should_AcceptTheMarker_When_TheEventListCarriesOneTaggedVariant', () => {
    expect<Workflow.Inhabited<ReadonlyArray<DecisionOne>, never>>().type.toBe<Top>()
  })

  it('Should_RefuseTheMarker_When_TheEventListCarriesAnUntaggedElement', () => {
    expect<Workflow.Inhabited<ReadonlyArray<UntaggedMember>, never>>().type.toBe<
      Workflow.UntaggedDecision
    >()
  })

  it('Should_RefuseTheMarker_When_TheExclusiveDecisionCarriesAnErrorClass', () => {
    expect<Workflow.Inhabited<LoneDecision | DecisionError, CommandRefused>>().type.toBe<
      Workflow.ErrorClassDecision
    >()
  })

  it('Should_RefuseTheMarker_When_TheEventListCarriesAnErrorClass', () => {
    expect<Workflow.Inhabited<ReadonlyArray<DecisionError>, never>>().type.toBe<Workflow.ErrorClassDecision>()
  })

  it('Should_RefuseTheMarker_When_TheErrorChannelCarriesNoTag', () => {
    expect<Workflow.Inhabited<DecisionVariants, UntaggedMember>>().type.toBe<Workflow.UntaggedError>()
  })

  it('Should_RefuseTheMarker_When_AVariantTagIsNotALiteral', () => {
    expect<Workflow.Inhabited<DecisionOne | WideTagMember, CommandRefused>>().type.toBe<
      Workflow.UntaggedDecision
    >()
    expect<Workflow.Inhabited<DecisionOne | IndexedMember, CommandRefused>>().type.toBe<
      Workflow.UntaggedDecision
    >()
  })

  it('Should_RefuseTheMarker_When_TheErrorTagIsNotALiteral', () => {
    expect<Workflow.Inhabited<DecisionVariants, WideTagMember>>().type.toBe<Workflow.UntaggedError>()
    expect<Workflow.Inhabited<DecisionVariants, IndexedMember>>().type.toBe<Workflow.UntaggedError>()
    expect<Workflow.Inhabited<DecisionVariants, CommandRefused | WideTagMember>>().type.toBe<Workflow.UntaggedError>()
  })

  it('Should_RefuseTheMarker_When_TheDecisionChannelIsNever', () => {
    expect<Workflow.Inhabited<never, CommandRefused>>().type.toBe<Workflow.UninhabitedDecision>()
  })
})

describe('the branded decision object', () => {
  it('Should_SupportOnlyPropertyDecisionConsumers', () => {
    expect(acceptTaggedCommand.decide).type.toBeCallableWith(TaggedCmd.make({ value: 1 }))
    expect(acceptTaggedCommand).type.not.toBeAssignableTo<
      (command: TaggedCmd) => Result.Result<DecisionVariants, CommandRefused>
    >()
  })

  it('Should_RefuseACopy_When_ItsDeciderIsReplaced', () => {
    const replaced = {
      ...acceptTaggedCommand,
      decide: ({ value }: TaggedCmd) => Result.succeed(DecisionOne.make({ value })),
    }
    expect(replaced).type.not.toBeAssignableTo<Workflow.Workflow<TaggedCmd, DecisionVariants, CommandRefused>>()
    expect(acceptTaggedCommand).type.toBeAssignableTo<
      Workflow.Workflow<TaggedCmd, DecisionVariants, CommandRefused>
    >()
  })

  it('Should_RefuseAnUnbrandedDecisionObject', () => {
    expect(unbrandedDecision).type.not.toBeAssignableTo<typeof acceptTaggedCommand>()
    expect(unbrandedDecision).type.not.toBeAssignableTo<
      Workflow.Workflow<TaggedCmd, DecisionVariants, CommandRefused>
    >()
  })

  it('Should_AllowEncodingServices_ButRefuseDecodingServices', () => {
    expect(Workflow.make).type.toBeCallableWith({
      name: 'test.encoding_workflow',
      command: encodingCommand,
      decision: Decision,
      error: CommandRefused,
      decide: ({ value }: EncodingCommand['Type']) => Result.succeed(DecisionOne.make({ value })),
    })
    expect(Workflow.make).type.not.toBeCallableWith({
      name: 'test.decoding_workflow',
      command: decodingCommand,
      decision: Decision,
      error: CommandRefused,
      decide: ({ value }: DecodingCommand['Type']) => Result.succeed(DecisionOne.make({ value })),
    })
  })
})

describe('the decoded-command workflow the fixtures publish', () => {
  it('Should_BrandTheAdmissionWorkflow_When_TheDecisionAndErrorSchemasAreDeclared', () => {
    expect(admitDecodedCommand.decide).type.toBeCallableWith(Decoded.make({ length: 4 }))
    expect(admitDecodedCommand.decide).type.not.toBeCallableWith(TaggedCmd.make({ value: 0 }))
  })
})

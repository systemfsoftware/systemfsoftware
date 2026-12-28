import { Workflow } from '@systemfsoftware/effect-machine'
import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'
import { describe, expect, it } from 'tstyche'

import {
  acceptTaggedCommand,
  Decision,
  DecisionOne,
  DecisionTwo,
  TaggedCmd,
} from './__fixtures__/accept-tagged-command.js'
import {
  AdmissionDecision,
  admitDecodedCommand,
  Admitted,
  Decoded,
  Malformed,
  Rejected,
} from './__fixtures__/admit-decoded-command.js'
import { CommandRefused, StructCmd, UntaggedEventList } from './__fixtures__/Command.fixture.js'
import {
  DecisionError,
  ErrorClassDecision,
  ErrorClassEventList,
  LoneDecision,
  LoneErrorEventList,
  SingleEventList,
} from './__fixtures__/Decision.fixture.js'
import { refuseWidenedCommand, WidenedOne, WidenedTwo } from './__fixtures__/refuse-widened-command.js'

type Top<A = unknown> = A
type DecisionVariants = DecisionOne | DecisionTwo

interface UntaggedMember {
  readonly value: number
}

interface WideTagMember {
  readonly _tag: string
  readonly value: number
}

type IndexedMember = Readonly<Record<string, 'Fail'>>

interface UnbrandedOne {
  readonly _tag: 'UnbrandedOne'
  readonly one: number
}

interface UnbrandedTwo {
  readonly _tag: 'UnbrandedTwo'
  readonly two: string
}

declare const FamilyOne: unique symbol
declare const FamilyTwo: unique symbol

interface SplitOne {
  readonly _tag: 'SplitOne'
  readonly [FamilyOne]: typeof FamilyOne
}

interface SplitTwo {
  readonly _tag: 'SplitTwo'
  readonly [FamilyTwo]: typeof FamilyTwo
}

interface EncodingCommand extends Schema.Constraint {
  readonly fields: { readonly value: typeof Schema.Int }
  readonly [Workflow.InstrumentationBrand]: {}
  readonly Type: { readonly value: number }
  readonly DecodingServices: never
  readonly EncodingServices: 'EncodeCommand'
}

interface DecodingCommand extends Schema.Constraint {
  readonly fields: { readonly value: typeof Schema.Int }
  readonly [Workflow.InstrumentationBrand]: {}
  readonly Type: { readonly value: number }
  readonly DecodingServices: 'DecodeCommand'
}

class UnlabelledCmd extends Schema.TaggedClass<UnlabelledCmd, { readonly brand: unique symbol }>()('UnlabelledCmd', {
  value: Schema.Int,
}) {}

class NothingToTraceCmd
  extends Schema.TaggedClass<NothingToTraceCmd, { readonly brand: unique symbol }>()('NothingToTraceCmd', {
    value: Schema.Int,
  })
{
  static readonly [Workflow.InstrumentationBrand] = {} as const
}

declare const encodingCommand: EncodingCommand
declare const decodingCommand: DecodingCommand
declare const unbrandedDecision: {
  readonly decide: (command: TaggedCmd) => Result.Result<DecisionVariants, CommandRefused>
}

declare const NarrowSlotBrandTypeId: unique symbol

interface NarrowSlotOne {
  readonly _tag: 'NarrowSlotOne'
  readonly [NarrowSlotBrandTypeId]: typeof NarrowSlotBrandTypeId
}

interface NarrowSlotTwo {
  readonly _tag: 'NarrowSlotTwo'
  readonly [NarrowSlotBrandTypeId]: typeof NarrowSlotBrandTypeId
}

interface WidenedSlotOne {
  readonly _tag: 'WidenedSlotOne'
  readonly [FamilyOne]: symbol
}

interface WidenedSlotTwo {
  readonly _tag: 'WidenedSlotTwo'
  readonly [FamilyOne]: symbol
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
declare const decideUnbrandedOverTagged: (
  command: TaggedCmd,
) => Result.Result<UnbrandedOne | UnbrandedTwo, CommandRefused>
declare const decideSplitOverTagged: (command: TaggedCmd) => Result.Result<SplitOne | SplitTwo, CommandRefused>
declare const decideNarrowSlotOverTagged: (
  command: TaggedCmd,
) => Result.Result<NarrowSlotOne | NarrowSlotTwo, CommandRefused>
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
  it('Should_RefuseAPlainStructCommand_When_ItIsNotAClassWithLabels', () => {
    expect<typeof Workflow.make>().type.not.toBeCallableWith({
      name: 'test.struct_workflow',
      command: StructCmd,
      decision: Decision,
      error: CommandRefused,
      decide: decideOverStruct,
    })
  })

  it('Should_RefuseACommandClass_When_ItDeclaresNoLabels', () => {
    expect<typeof Workflow.make>().type.not.toBeCallableWith({
      name: 'test.unlabelled_workflow',
      command: UnlabelledCmd,
      decision: Decision,
      error: CommandRefused,
      decide: decideOverValue,
    })
  })

  it('Should_AcceptACommandClass_When_ItDeclaresNothingToTrace', () => {
    expect<typeof Workflow.make>().type.toBeCallableWith({
      name: 'test.nothing_to_trace_workflow',
      command: NothingToTraceCmd,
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

  it('Should_RefuseAnUnbrandedUnion_When_NoSharedTypeIdBindsIt', () => {
    expect<typeof Workflow.make>().type.not.toBeCallableWith({
      name: 'test.tagged_workflow',
      command: TaggedCmd,
      decision: Decision,
      error: CommandRefused,
      decide: decideUnbrandedOverTagged,
    })
  })

  it('Should_RefuseDivergentTypeIds_When_TheVariantsCarrySeparateFamilies', () => {
    expect<typeof Workflow.make>().type.not.toBeCallableWith({
      name: 'test.tagged_workflow',
      command: TaggedCmd,
      decision: Decision,
      error: CommandRefused,
      decide: decideSplitOverTagged,
    })
  })

  it('Should_RefuseTheNarrowSlotBrand_When_TheSlotKeepsTheUniqueSymbol', () => {
    expect<typeof Workflow.make>().type.not.toBeCallableWith({
      name: 'test.tagged_workflow',
      command: TaggedCmd,
      decision: Decision,
      error: CommandRefused,
      decide: decideNarrowSlotOverTagged,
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

  it('Should_AcceptAnEventList_When_TheElementsShareOneTypeId', () => {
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

  it('Should_RefuseAnEventList_When_TheElementsCarryDivergentTypeIds', () => {
    expect<Workflow.Inhabited<ReadonlyArray<SplitOne | SplitTwo>, never>>().type.toBe<
      Workflow.UnsharedTypeId
    >()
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
  it('Should_RefuseTheMarker_When_TheUnionSharesNoProperty', () => {
    expect<Workflow.Inhabited<UnbrandedOne | UnbrandedTwo, CommandRefused>>().type.toBe<
      Workflow.UnsharedTypeId
    >()
  })

  it('Should_RefuseTheMarker_When_TwoFamiliesCarryDivergentTypeIds', () => {
    expect<Workflow.Inhabited<SplitOne | SplitTwo, CommandRefused>>().type.toBe<Workflow.UnsharedTypeId>()
  })

  it('Should_RefuseTheMarker_When_AnInterfaceCarriesTheNarrowSlotBrand', () => {
    expect<Workflow.Inhabited<NarrowSlotOne | NarrowSlotTwo, CommandRefused>>().type.toBe<
      Workflow.UnsharedTypeId
    >()
  })

  it('Should_AcceptTheMarker_When_TheClassFamilyCarriesTheWidenedSlot', () => {
    expect<Workflow.Inhabited<WidenedSlotOne | WidenedSlotTwo, CommandRefused>>().type.toBe<Top>()
  })

  it('Should_AcceptTheMarker_When_TheGenuineTaggedClassFamilyCarriesTheFieldInitializerBrand', () => {
    expect<Workflow.Inhabited<DecisionVariants, CommandRefused>>().type.toBe<Top>()
  })

  it('Should_RefuseTheMarker_When_TheDecisionCarriesAnUntaggedVariant', () => {
    expect<Workflow.Inhabited<DecisionOne | UntaggedMember, CommandRefused>>().type.toBe<
      Workflow.UntaggedDecision & Workflow.UnsharedTypeId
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
      Workflow.UntaggedDecision & Workflow.UnsharedTypeId
    >()
  })

  it('Should_RefuseTheMarker_When_TheEventListCarriesDivergentTypeIds', () => {
    expect<Workflow.Inhabited<ReadonlyArray<SplitOne | SplitTwo>, never>>().type.toBe<
      Workflow.UnsharedTypeId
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
      Workflow.UntaggedDecision & Workflow.UnsharedTypeId
    >()
    expect<Workflow.Inhabited<DecisionOne | IndexedMember, CommandRefused>>().type.toBe<
      Workflow.UntaggedDecision & Workflow.UnsharedTypeId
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

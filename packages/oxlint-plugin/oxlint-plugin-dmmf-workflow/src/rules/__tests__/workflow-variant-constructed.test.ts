import { RuleTester } from 'oxlint/plugins-dev'
import * as vitest from 'vitest'

import { workflowVariantConstructed } from '../workflow-variant-constructed.js'

RuleTester.it = vitest.it
RuleTester.itOnly = vitest.it.only
RuleTester.describe = vitest.describe

const ruleTester = new RuleTester({
  languageOptions: {
    parserOptions: {
      lang: 'ts',
    },
  },
})

// The expected report data is written out here rather than imported from the rule's
// config: an import would compare the config with itself and pass on any rewording.
const UNCONSTRUCTED_EXPECTED =
  'a construction site in this file for every variant the construction declares in its decision and error channels'
const UNCONSTRUCTED_ACTUAL = 'a declared variant that no code in this file builds'
const UNCONSTRUCTED_FIX =
  'build the variant in this file with X(…), new X(…), X.make(…) or an object carrying its _tag, or delete it from the union and from every dispatch over it'

const variantError = (name: string): { readonly messageId: string; readonly data: Record<string, string> } => ({
  messageId: 'unconstructedVariant',
  data: { name, expected: UNCONSTRUCTED_EXPECTED, actual: UNCONSTRUCTED_ACTUAL, fix: UNCONSTRUCTED_FIX },
})

ruleTester.run('workflow-variant-constructed', workflowVariantConstructed, {
  valid: [
    {
      name: 'Should_Pass_When_EveryDataTaggedEnumVariantIsBuilt',
      filename: '/repo/pkg/src/admit-amount.ts',
      code: `import { Workflow } from '@systemfsoftware/effect-machine'
import { Data, Result } from 'effect'

type Amount = { readonly amount: number }
type AmountDecision = Data.TaggedEnum<{ Admitted: {}; Rejected: { readonly amount: number } }>
const { Admitted, Rejected } = Data.taggedEnum<AmountDecision>()
class Overflow extends Data.TaggedError('Overflow')<{}> {}

export const admitAmount = Workflow.make<Amount, AmountDecision, Overflow>({
  name: 'amount.admit',
  decide: ({ amount }) => {
    if (amount > 99) return Result.fail(new Overflow())
    return Result.succeed(amount > 0 ? Admitted() : Rejected({ amount }))
  },
})
`,
    },
    {
      name: 'Should_Pass_When_ADataConstructorIsHandedToAnotherFunction',
      filename: '/repo/pkg/src/admit-amount.ts',
      code: `import { Workflow } from '@systemfsoftware/effect-machine'
import { Data, Result } from 'effect'

type Amount = { readonly amount: number }
type AmountDecision = Data.TaggedEnum<{ Admitted: {}; Rejected: { readonly amount: number } }>
const { Admitted, Rejected } = Data.taggedEnum<AmountDecision>()
class Overflow extends Data.TaggedError('Overflow')<{}> {}

export const admitAmount = Workflow.make<Amount, AmountDecision, Overflow>({
  name: 'amount.admit',
  decide: ({ amount }) => {
    if (amount > 99) return Result.fail(new Overflow())
    return Result.succeed(amount > 0 ? Admitted() : [{ amount }].map(Rejected)[0])
  },
})
`,
    },
    {
      name: 'Should_Pass_When_PlainObjectsCarryEveryDeclaredTag',
      filename: '/repo/pkg/src/admit-amount.ts',
      code: `import { Workflow } from '@systemfsoftware/effect-machine'
import { Result } from 'effect'

interface Admitted {
  readonly _tag: 'Admitted'
}
type Rejected = { readonly _tag: 'Rejected' }

export const admitAmount = Workflow.make<number, Admitted | Rejected>({
  name: 'amount.admit',
  decide: (amount) => Result.succeed({ _tag: amount > 0 ? 'Admitted' : 'Rejected' }),
})
`,
    },
    {
      // Kills the mutant that reports a lawful file: every variant the named alias
      // declares is constructed, one per Match arm.
      name: 'Should_Pass_When_EveryVariantOfANamedAliasIsConstructedInAMatchArm',
      filename: '/repo/pkg/src/admit-amount.workflow.ts',
      code: `import { Workflow } from '@systemfsoftware/effect-machine'
import * as Match from 'effect/Match'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

export class Admitted extends S.TaggedClass<Admitted>()('Admitted', {}) {}
export class Rejected extends S.TaggedClass<Rejected>()('Rejected', {}) {}
export type AmountDecision = Admitted | Rejected

export const admitAmount = Workflow.make({
  name: 'fixture.decision',
  decide: (command: AmountCommand): Result.Result<AmountDecision, never> =>
    Match.value(command.amount > 0).pipe(
      Match.when(true, () => Result.succeed(new Admitted({}))),
      Match.when(false, () => Result.succeed(new Rejected({}))),
      Match.exhaustive,
    ),
})
`,
    },
    {
      // Kills the mutant that recognizes only \`new X(…)\`: a variant built through
      // its schema's own \`make\` is constructed just the same.
      name: 'Should_Pass_When_AVariantIsConstructedThroughItsSchemaMake',
      filename: '/repo/pkg/src/choose-restart-strategy.workflow.ts',
      code: `import { Workflow } from '@systemfsoftware/effect-machine'
import * as Match from 'effect/Match'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

export class RestartDecisionContinue extends S.TaggedClass<RestartDecisionContinue>()('Continue', {}) {}
export class RestartDecisionRestart extends S.TaggedClass<RestartDecisionRestart>()('Restart', {}) {}
export type RestartDecisionOutcome = Result.Result<RestartDecisionContinue | RestartDecisionRestart, never>

export const chooseStrategy = Workflow.make({
  name: 'fixture.decision',
  decide: (command: DecideInput): RestartDecisionOutcome =>
    Match.value(command.intensityExceeded).pipe(
      Match.when(true, () => Result.succeed(RestartDecisionContinue.make())),
      Match.when(false, () => Result.succeed(RestartDecisionRestart.make({ indices: [command.failedIndex] }))),
      Match.exhaustive,
    ),
})
`,
    },
    {
      // Kills the mutant that judges names it cannot resolve: an imported variant is
      // not declared in this file, so this file's AST cannot decide its reach.
      name: 'Should_Pass_When_TheDeclaredVariantsAreImportedRatherThanDeclaredHere',
      filename: '/repo/pkg/src/admit-decoded-command.workflow.ts',
      code: `import { Workflow } from '@systemfsoftware/effect-machine'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'
import { Admitted, Rejected } from './admit-variants.schema.js'

export const admitDecodedCommand = Workflow.make({
  name: 'fixture.decision',
  decide: (command: SettleCommand): Result.Result<Admitted | Rejected, never> => Result.succeed(command.decision),
})
`,
    },
    {
      // Kills the mutant that visits a type-test probe: \`*.tst.ts\` asserts what the
      // constructor promises, runs nowhere, and is exempt — the same costume as the
      // invalid fixture below is silent under this filename.
      name: 'Should_Pass_When_TheFileIsATypeTestProbe',
      filename: '/repo/pkg/test-types/Workflow.tst.ts',
      code: `import { Workflow } from '@systemfsoftware/effect-machine'
import * as Match from 'effect/Match'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

export class Admitted extends S.TaggedClass<Admitted>()('Admitted', {}) {}
export class Rejected extends S.TaggedClass<Rejected>()('Rejected', {}) {}

export const admitAmount = Workflow.make({
  name: 'fixture.decision',
  decide: (command: AmountCommand): Result.Result<Admitted | Rejected, never> =>
    Match.value(command.amount > 0).pipe(
      Match.when(true, () => Result.succeed(new Admitted({}))),
      Match.when(false, () => Result.succeed(new Admitted({}))),
      Match.exhaustive,
    ),
})
`,
    },
    {
      // Kills the mutant that invents a channel: no return annotation declares one,
      // so there is no declared variant set to judge.
      name: 'Should_Pass_When_TheDeciderDeclaresNoReturnAnnotation',
      filename: '/repo/pkg/src/admit-amount.workflow.ts',
      code: `import { Workflow } from '@systemfsoftware/effect-machine'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

export const admitAmount = Workflow.make({
  name: 'fixture.decision',
  decide: (command: AmountCommand) => Result.succeed(command.decision),
})
`,
    },
    {
      // Kills the mutant that scopes construction to the decider body: construction
      // is a file-wide fact, so a variant built by a file-local helper counts.
      name: 'Should_Pass_When_TheVariantsAreConstructedByAFileLocalHelper',
      filename: '/repo/pkg/src/admit-amount.workflow.ts',
      code: `import { Workflow } from '@systemfsoftware/effect-machine'
import * as Match from 'effect/Match'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

export class Admitted extends S.TaggedClass<Admitted>()('Admitted', {}) {}
export class Rejected extends S.TaggedClass<Rejected>()('Rejected', {}) {}

const decisionFor = (amount: number): Admitted | Rejected =>
  Match.value(amount > 0).pipe(
    Match.when(true, () => new Admitted({})),
    Match.when(false, () => new Rejected({})),
    Match.exhaustive,
  )

export const admitAmount = Workflow.make({
  name: 'fixture.decision',
  decide: (command: AmountCommand): Result.Result<Admitted | Rejected, never> =>
    Result.succeed(decisionFor(command.amount)),
})
`,
    },
    {
      // Kills the mutant that reads a type reference as a construction: a type query
      // is erased, so no boundary and no verdict exist in this file.
      name: 'Should_Pass_When_TheConstructorIsReferencedOnlyAsAType',
      filename: '/repo/pkg/src/admit-amount.kernel.ts',
      code: `import { Workflow } from '@systemfsoftware/effect-machine'

export type AdmitSignature = typeof Workflow.make
`,
    },
    {
      // Kills the mutant that reads a Schema.Union const as a variant name of its own:
      // the const's members are the declared variants, and both are constructed.
      name: 'Should_Pass_When_TheDeclaredUnionIsASchemaUnionConst',
      filename: '/repo/pkg/src/admit-survivors-run.workflow.ts',
      code: `import { Workflow } from '@systemfsoftware/effect-machine'
import * as Match from 'effect/Match'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

export class Admitted extends S.TaggedClass<Admitted>()('Admitted', {}) {}
export class NoSurvivors extends S.TaggedClass<NoSurvivors>()('NoSurvivors', {}) {}
export class SurvivorsRejection extends S.TaggedError<SurvivorsRejection>()('SurvivorsRejection', {}) {}
export const SurvivorsAdmission = S.Union([Admitted, NoSurvivors])
export type SurvivorsAdmission = S.Schema.Type<typeof SurvivorsAdmission>

export const admitSurvivorsRun = Workflow.make({
  name: 'fixture.decision',
  decide: (command: AdmitSurvivorsRunCommand): Result.Result<SurvivorsAdmission, SurvivorsRejection> =>
    Match.value(command.outcome).pipe(
      Match.when('admitted', () => Result.succeed(Admitted.make({ survivors: command.priorSurvivors }))),
      Match.when('none', () => Result.succeed(NoSurvivors.make())),
      Match.when('rejected', () => Result.fail(SurvivorsRejection.make({ reason: 'no-report' }))),
      Match.exhaustive,
    ),
})
`,
    },
    {
      name: 'Should_Pass_When_TheDeclaredUnionIsANestedSchemaUnionConstAndEveryMemberIsConstructed',
      filename: '/repo/pkg/src/admit-survivors-run.workflow.ts',
      code: `import { Workflow } from '@systemfsoftware/effect-machine'
import * as Match from 'effect/Match'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

export class Admitted extends S.TaggedClass<Admitted>()('Admitted', {}) {}
export class NoSurvivors extends S.TaggedClass<NoSurvivors>()('NoSurvivors', {}) {}
export class Withdrawn extends S.TaggedClass<Withdrawn>()('Withdrawn', {}) {}
export class SurvivorsRejection extends S.TaggedError<SurvivorsRejection>()('SurvivorsRejection', {}) {}
export const SurvivorsAdmission = S.Union([S.Union([Admitted, NoSurvivors]), Withdrawn])
export type SurvivorsAdmission = S.Schema.Type<typeof SurvivorsAdmission>

export const admitSurvivorsRun = Workflow.make({
  name: 'fixture.decision',
  decide: (command: AdmitSurvivorsRunCommand): Result.Result<SurvivorsAdmission, SurvivorsRejection> =>
    Match.value(command.outcome).pipe(
      Match.when('admitted', () => Result.succeed(Admitted.make({ survivors: command.priorSurvivors }))),
      Match.when('none', () => Result.succeed(NoSurvivors.make())),
      Match.when('withdrawn', () => Result.succeed(Withdrawn.make())),
      Match.when('rejected', () => Result.fail(SurvivorsRejection.make({ reason: 'no-report' }))),
      Match.exhaustive,
    ),
})
`,
    },
    {
      name: 'Should_Pass_When_TheSchemaNamespaceIsAliasedAndEveryMemberIsConstructed',
      filename: '/repo/pkg/src/admit-survivors-run.workflow.ts',
      code: `import { Workflow } from '@systemfsoftware/effect-machine'
import * as Match from 'effect/Match'
import * as Result from 'effect/Result'
import * as Sx from 'effect/Schema'

export class Admitted extends Sx.TaggedClass<Admitted>()('Admitted', {}) {}
export class NoSurvivors extends Sx.TaggedClass<NoSurvivors>()('NoSurvivors', {}) {}
export const SurvivorsAdmission = Sx.Union([Admitted, NoSurvivors])
export type SurvivorsAdmission = Sx.Schema.Type<typeof SurvivorsAdmission>

export const admitSurvivorsRun = Workflow.make({
  name: 'fixture.decision',
  decide: (command: AdmitSurvivorsRunCommand): Result.Result<SurvivorsAdmission, never> =>
    Match.value(command.priorSurvivors.length > 0).pipe(
      Match.when(true, () => Result.succeed(Admitted.make({ survivors: command.priorSurvivors }))),
      Match.when(false, () => Result.succeed(NoSurvivors.make())),
      Match.exhaustive,
    ),
})
`,
    },
    {
      // Reclassified from invalid: the annotation names `accepted`, a local bound to a
      // constructed value — a value written in type position, which the compiler already
      // rejects (TS2749). A local is not a variant class this file declares, so the split
      // rule finds no declared class under the annotation's name and falls silent.
      name: 'Should_TraceTheUnionMemberToTheValueBoundLocal_When_TheLocalIsBoundWithNew',
      filename: '/repo/pkg/src/admit-amount.workflow.ts',
      code: `import { Workflow } from '@systemfsoftware/effect-machine'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

export class Admitted extends S.TaggedClass<Admitted>()('Admitted', {}) {}

const accepted = new Admitted({})

export const admitAmount = Workflow.make({
  name: 'fixture.decision',
  decide: (command: AmountCommand): Result.Result<accepted, never> => Result.succeed(accepted),
})
`,
    },
    {
      // Reclassified from invalid, same shape as the fixture above through the
      // assertion form of a value binding: `const` in type position, TS2749.
      name: 'Should_TraceTheUnionMemberToTheValueBoundLocal_When_TheLocalIsBoundWithAnAssertion',
      filename: '/repo/pkg/src/admit-amount.workflow.ts',
      code: `import { Workflow } from '@systemfsoftware/effect-machine'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

export class Admitted extends S.TaggedClass<Admitted>()('Admitted', {}) {}

const accepted = new Admitted({}) as Admitted

export const admitAmount = Workflow.make({
  name: 'fixture.decision',
  decide: (command: AmountCommand): Result.Result<accepted, never> => Result.succeed(accepted),
})
`,
    },
    {
      // Locator-form pin: the decision may be a same-file reference, shorthand or
      // computed `Workflow['make']` — the body is found either way, and every variant
      // it declares is constructed here, so all three stay silent.
      name: 'Should_Pass_When_TheDecisionIsAShorthandReferencedFunctionBehindAComputedMake',
      filename: '/repo/pkg/src/admit-amount.workflow.ts',
      code: `import { Workflow } from '@systemfsoftware/effect-machine'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

export class Admitted extends S.TaggedClass<Admitted>()('Admitted', {}) {}
export class Rejected extends S.TaggedClass<Rejected>()('Rejected', {}) {}

const decide = (command: AmountCommand): Result.Result<Admitted | Rejected, never> =>
  Match.value(command.amount > 0).pipe(
    Match.when(true, () => Result.succeed(new Admitted({}))),
    Match.when(false, () => Result.succeed(new Rejected({}))),
    Match.exhaustive,
  )

export const admitAmount = Workflow['make']({
  name: 'fixture.decision',
  decide,
})
`,
    },
  ],
  invalid: [
    {
      name: 'Should_ReportTheUnconstructedVariant_When_ADataTaggedEnumKeyIsNeverBuilt',
      filename: '/repo/pkg/src/admit-amount.ts',
      code: `import { Workflow } from '@systemfsoftware/effect-machine'
import { Data, Result } from 'effect'

type Amount = { readonly amount: number }
type AmountDecision = Data.TaggedEnum<{ Admitted: {}; Rejected: { readonly amount: number } }>
const { Admitted, Rejected } = Data.taggedEnum<AmountDecision>()
class Overflow extends Data.TaggedError('Overflow')<{}> {}

export const admitAmount = Workflow.make<Amount, AmountDecision, Overflow>({
  name: 'amount.admit',
  decide: ({ amount }) => {
    if (amount > 99) return Result.fail(new Overflow())
    return Result.succeed(Admitted())
  },
})
`,
      errors: [variantError('the declared decision variant Rejected')],
    },
    {
      name: 'Should_ReportTheUnconstructedError_When_ADataTaggedErrorIsNeverBuilt',
      filename: '/repo/pkg/src/admit-amount.ts',
      code: `import { Workflow } from '@systemfsoftware/effect-machine'
import { Data, Result } from 'effect'

type Amount = { readonly amount: number }
type AmountDecision = Data.TaggedEnum<{ Admitted: {}; Rejected: { readonly amount: number } }>
const { Admitted, Rejected } = Data.taggedEnum<AmountDecision>()
class Overflow extends Data.TaggedError('Overflow')<{}> {}

export const admitAmount = Workflow.make<Amount, AmountDecision, Overflow>({
  name: 'amount.admit',
  decide: ({ amount }) => {
    return Result.succeed(amount > 0 ? Admitted() : Rejected({ amount }))
  },
})
`,
      errors: [variantError('the declared error variant Overflow')],
    },
    {
      name: 'Should_ReportTheUnconstructedVariant_When_APlainTagIsOnlyMentioned',
      filename: '/repo/pkg/src/admit-amount.ts',
      code: `import { Workflow } from '@systemfsoftware/effect-machine'
import { Result } from 'effect'

interface Admitted {
  readonly _tag: 'Admitted'
}
type Rejected = { readonly _tag: 'Rejected' }

export const admitAmount = Workflow.make<number, Admitted | Rejected>({
  name: 'amount.admit',
  decide: (amount) => Result.succeed({ _tag: 'Admitted', note: 'Rejected' }),
})
`,
      errors: [variantError('the declared decision variant Rejected')],
    },
    {
      // Kills the mutant that never reports: one variant of the named alias has no
      // construction site, so exactly one report naming it must appear.
      name: 'Should_ReportTheUnconstructedVariant_When_ANamedAliasUnionIsHalfConstructed',
      filename: '/repo/pkg/src/admit-amount.workflow.ts',
      code: `import { Workflow } from '@systemfsoftware/effect-machine'
import * as Match from 'effect/Match'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

export class Admitted extends S.TaggedClass<Admitted>()('Admitted', {}) {}
export class Rejected extends S.TaggedClass<Rejected>()('Rejected', {}) {}
export type AmountDecision = Admitted | Rejected

export const admitAmount = Workflow.make({
  name: 'fixture.decision',
  decide: (command: AmountCommand): Result.Result<AmountDecision, never> =>
    Match.value(command.amount > 0).pipe(
      Match.when(true, () => Result.succeed(new Admitted({}))),
      Match.when(false, () => Result.succeed(new Admitted({}))),
      Match.exhaustive,
    ),
})
`,
      errors: [variantError('the declared decision variant Rejected')],
    },
    {
      // Kills the mutant that reads only a named alias: the inline Result.Result<…>
      // annotation is the other declared form, and the union member it names goes
      // unconstructed here.
      name: 'Should_ReportTheUnconstructedVariant_When_TheReturnAnnotationDeclaresTheUnionInline',
      filename: '/repo/pkg/src/admit-amount.workflow.ts',
      code: `import { Workflow } from '@systemfsoftware/effect-machine'
import * as Match from 'effect/Match'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

export class Admitted extends S.TaggedClass<Admitted>()('Admitted', {}) {}
export class Rejected extends S.TaggedClass<Rejected>()('Rejected', {}) {}

export const admitAmount = Workflow.make({
  name: 'fixture.decision',
  decide: (command: AmountCommand): Result.Result<Admitted | Rejected, never> =>
    Match.value(command.amount > 0).pipe(
      Match.when(true, () => Result.succeed(new Admitted({}))),
      Match.when(false, () => Result.succeed(new Admitted({}))),
      Match.exhaustive,
    ),
})
`,
      errors: [variantError('the declared decision variant Rejected')],
    },
    {
      // Kills the mutant that reads only the decision channel: the error union is
      // declared by the same annotation, and Refused is never built.
      name: 'Should_ReportTheUnconstructedError_When_OneDeclaredErrorVariantIsNeverBuilt',
      filename: '/repo/pkg/src/admit-amount.workflow.ts',
      code: `import { Workflow } from '@systemfsoftware/effect-machine'
import * as Match from 'effect/Match'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

export class Admitted extends S.TaggedClass<Admitted>()('Admitted', {}) {}
export class Malformed extends S.TaggedError<Malformed>()('Malformed', {}) {}
export class Refused extends S.TaggedError<Refused>()('Refused', {}) {}

export const admitAmount = Workflow.make({
  name: 'fixture.decision',
  decide: (command: AmountCommand): Result.Result<Admitted, Malformed | Refused> =>
    Match.value(command.amount > 0).pipe(
      Match.when(true, () => Result.succeed(new Admitted({}))),
      Match.when(false, () => Result.fail(new Malformed({}))),
      Match.exhaustive,
    ),
})
`,
      errors: [variantError('the declared error variant Refused')],
    },
    {
      // Kills the mutant that reads text instead of the syntax tree: a variant named
      // in a comment and in a string literal has no construction site.
      name: 'Should_ReportTheUnconstructedVariant_When_TheOnlyMentionIsACommentOrString',
      filename: '/repo/pkg/src/admit-amount.workflow.ts',
      code: `import { Workflow } from '@systemfsoftware/effect-machine'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

export class Admitted extends S.TaggedClass<Admitted>()('Admitted', {}) {}
export class Rejected extends S.TaggedClass<Rejected>()('Rejected', {}) {}

// new Rejected({}) belongs here once the ledger can refuse an amount.
const note = 'new Rejected({})'

export const admitAmount = Workflow.make({
  name: 'fixture.decision',
  decide: (command: AmountCommand): Result.Result<Admitted | Rejected, never> => Result.succeed(new Admitted({})),
})
`,
      errors: [variantError('the declared decision variant Rejected')],
    },
    {
      // Kills the mutant that stops at a union alias: the aliases that name the whole
      // Result — the production form — are followed one hop to the channels inside.
      name: 'Should_ReportTheUnconstructedVariant_When_TheResultIsNamedByAnInFileAlias',
      filename: '/repo/pkg/src/choose-restart-strategy.workflow.ts',
      code: `import { Workflow } from '@systemfsoftware/effect-machine'
import * as Match from 'effect/Match'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

export class RestartDecisionContinue extends S.TaggedClass<RestartDecisionContinue>()('Continue', {}) {}
export class RestartDecisionRestart extends S.TaggedClass<RestartDecisionRestart>()('Restart', {}) {}

export type RestartDecisionOutcome = Result.Result<RestartDecisionContinue | RestartDecisionRestart, never>

export const chooseStrategy = Workflow.make({
  name: 'fixture.decision',
  decide: (command: DecideInput): RestartDecisionOutcome =>
    Match.value(command.intensityExceeded).pipe(
      Match.when(true, () => Result.succeed(RestartDecisionContinue.make())),
      Match.when(false, () => Result.succeed(RestartDecisionContinue.make())),
      Match.exhaustive,
    ),
})
`,
      errors: [variantError('the declared decision variant RestartDecisionRestart')],
    },
    {
      // Kills the mutant that reads a Schema.Union const as a variant name of its own:
      // the const's members are the declared variants, and NoSurvivors has no site.
      name: 'Should_ReportTheUnconstructedVariant_When_TheDeclaredUnionIsASchemaUnionConst',
      filename: '/repo/pkg/src/admit-survivors-run.workflow.ts',
      code: `import { Workflow } from '@systemfsoftware/effect-machine'
import * as Match from 'effect/Match'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

export class Admitted extends S.TaggedClass<Admitted>()('Admitted', {}) {}
export class NoSurvivors extends S.TaggedClass<NoSurvivors>()('NoSurvivors', {}) {}
export const SurvivorsAdmission = S.Union([Admitted, NoSurvivors])
export type SurvivorsAdmission = S.Schema.Type<typeof SurvivorsAdmission>

export const admitSurvivorsRun = Workflow.make({
  name: 'fixture.decision',
  decide: (command: AdmitSurvivorsRunCommand): Result.Result<SurvivorsAdmission, never> =>
    Match.value(command.priorSurvivors.length > 0).pipe(
      Match.when(true, () => Result.succeed(Admitted.make({ survivors: command.priorSurvivors }))),
      Match.when(false, () => Result.succeed(Admitted.make({ survivors: [] }))),
      Match.exhaustive,
    ),
})
`,
      errors: [variantError('the declared decision variant NoSurvivors')],
    },
    {
      name: 'Should_ReportTheUnconstructedVariant_When_TheOnlyConstructionIsInATypePosition',
      filename: '/repo/pkg/src/admit-amount.workflow.ts',
      code: `import { Workflow } from '@systemfsoftware/effect-machine'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

export class Admitted extends S.TaggedClass<Admitted>()('Admitted', {}) {}
export class Rejected extends S.TaggedClass<Rejected>()('Rejected', {}) {}

export type RejectedKeyed = { [new Rejected({})]: string }

export const admitAmount = Workflow.make({
  name: 'fixture.decision',
  decide: (command: AmountCommand): Result.Result<Admitted | Rejected, never> => Result.succeed(new Admitted({})),
})
`,
      errors: [variantError('the declared decision variant Rejected')],
    },
    {
      name: 'Should_ReportTheUnconstructedVariant_When_TheDeclaredUnionIsANestedSchemaUnionConst',
      filename: '/repo/pkg/src/admit-survivors-run.workflow.ts',
      code: `import { Workflow } from '@systemfsoftware/effect-machine'
import * as Match from 'effect/Match'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

export class Admitted extends S.TaggedClass<Admitted>()('Admitted', {}) {}
export class NoSurvivors extends S.TaggedClass<NoSurvivors>()('NoSurvivors', {}) {}
export class Withdrawn extends S.TaggedClass<Withdrawn>()('Withdrawn', {}) {}
export class SurvivorsRejection extends S.TaggedError<SurvivorsRejection>()('SurvivorsRejection', {}) {}
export const SurvivorsAdmission = S.Union([S.Union([Admitted, NoSurvivors]), Withdrawn])
export type SurvivorsAdmission = S.Schema.Type<typeof SurvivorsAdmission>

export const admitSurvivorsRun = Workflow.make({
  name: 'fixture.decision',
  decide: (command: AdmitSurvivorsRunCommand): Result.Result<SurvivorsAdmission, SurvivorsRejection> =>
    Match.value(command.outcome).pipe(
      Match.when('admitted', () => Result.succeed(Admitted.make({ survivors: command.priorSurvivors }))),
      Match.when('none', () => Result.succeed(Admitted.make({ survivors: [] }))),
      Match.when('withdrawn', () => Result.succeed(Withdrawn.make())),
      Match.when('rejected', () => Result.fail(SurvivorsRejection.make({ reason: 'no-report' }))),
      Match.exhaustive,
    ),
})
`,
      errors: [variantError('the declared decision variant NoSurvivors')],
    },
    {
      name: 'Should_ReportTheUnconstructedVariant_When_TheSchemaNamespaceIsAliasedAndTheUnionIsHalfConstructed',
      filename: '/repo/pkg/src/admit-survivors-run.workflow.ts',
      code: `import { Workflow } from '@systemfsoftware/effect-machine'
import * as Match from 'effect/Match'
import * as Result from 'effect/Result'
import * as Sx from 'effect/Schema'

export class Admitted extends Sx.TaggedClass<Admitted>()('Admitted', {}) {}
export class NoSurvivors extends Sx.TaggedClass<NoSurvivors>()('NoSurvivors', {}) {}
export const SurvivorsAdmission = Sx.Union([Admitted, NoSurvivors])
export type SurvivorsAdmission = Sx.Schema.Type<typeof SurvivorsAdmission>

export const admitSurvivorsRun = Workflow.make({
  name: 'fixture.decision',
  decide: (command: AdmitSurvivorsRunCommand): Result.Result<SurvivorsAdmission, never> =>
    Match.value(command.priorSurvivors.length > 0).pipe(
      Match.when(true, () => Result.succeed(Admitted.make({ survivors: command.priorSurvivors }))),
      Match.when(false, () => Result.succeed(Admitted.make({ survivors: [] }))),
      Match.exhaustive,
    ),
})
`,
      errors: [variantError('the declared decision variant NoSurvivors')],
    },
    {
      // The decision is a shorthand-referenced module-scope function: the locator
      // must still resolve the body, or this half-constructed union goes silent.
      name: 'Should_ReportTheUnconstructedVariant_When_TheShorthandDecideHalfConstructsTheUnion',
      filename: '/repo/pkg/src/admit-amount.workflow.ts',
      code: `import { Workflow } from '@systemfsoftware/effect-machine'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

export class Admitted extends S.TaggedClass<Admitted>()('Admitted', {}) {}
export class Rejected extends S.TaggedClass<Rejected>()('Rejected', {}) {}

const decide = (command: AmountCommand): Result.Result<Admitted | Rejected, never> =>
  Result.succeed(new Admitted({}))

export const admitAmount = Workflow.make({
  name: 'fixture.decision',
  decide,
})
`,
      errors: [variantError('the declared decision variant Rejected')],
    },
  ],
})

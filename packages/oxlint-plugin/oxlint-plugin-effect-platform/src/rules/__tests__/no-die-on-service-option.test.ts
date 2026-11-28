import { RuleTester } from 'oxlint/plugins-dev'
import * as vitest from 'vitest'

import { noDieOnServiceOption } from '../no-die-on-service-option.js'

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

const reported = (tag: string, read: string, sink: string, fix: string) => ({
  messageId: 'defectOnNone' as const,
  data: { tag, read, sink, fix },
})

ruleTester.run('no-die-on-service-option', noDieOnServiceOption, {
  valid: [
    {
      name: 'Should_Pass_When_OrDieRunsBeforeTheFromOptionStep',
      code: `
        import { Effect } from 'effect'
        export const program = Effect.serviceOption(T).pipe(
          Effect.orDie,
          Effect.flatMap(Effect.fromOption(() => new Unavailable())),
        )
      `,
    },
    {
      name: 'Should_Pass_When_AnEffectFnInTheNoneBranchIsOnlyPassedAsData',
      code: `
        import { Effect, Option } from 'effect'
        export const program = Effect.gen(function*() {
          const v = yield* Effect.serviceOption(T)
          if (Option.isNone(v)) return register(Effect.fn(function*() { yield* Effect.die('later') }))
          return v.value
        })
      `,
    },
    {
      name: 'Should_Pass_When_ALaterMapperSeesTheFallbackRatherThanTheRead',
      code: `
        import { Effect, Option } from 'effect'
        export const program = Effect.serviceOption(T).pipe(
          Effect.map(Option.orElse(() => Option.some(fallback))),
          Effect.flatMap((o) => Effect.succeed(Option.getOrThrow(o))),
        )
      `,
    },
    {
      name: 'Should_Pass_When_ALaterIfDiesOnlyOnSome',
      code: `
        import { Effect, Option } from 'effect'
        export const program = Effect.gen(function*() {
          const v = yield* Effect.serviceOption(T)
          if (Option.isSome(v) && fast) return v.value
          if (Option.isSome(v)) { yield* Effect.die('x') }
          return 0
        })
      `,
    },
    {
      name: 'Should_Pass_When_AE4_GetOrElseFallsBack',
      code: `
        import { Effect, Option } from 'effect'
        export const stage = Effect.gen(function*() {
          return Option.getOrElse(yield* Effect.serviceOption(Stage), () => 'runtime')
        })
      `,
    },
    {
      name: 'Should_Pass_When_AE5_FromOptionKeepsATypedFailure',
      code: `
        import { Effect } from 'effect'
        export const program = Effect.serviceOption(V).pipe(
          Effect.flatMap(Effect.fromOption(() => new Unavailable())),
        )
      `,
    },
    {
      name: 'Should_Pass_When_AE7_DefectIsOnThePresentBranch',
      code: `
        import { Effect, Option } from 'effect'
        export const program = Effect.gen(function*() {
          const p = yield* Effect.serviceOption(I)
          if (Option.isSome(p) && selfAwait(p.value)) return yield* Effect.die('cannot await itself')
          return p
        })
      `,
    },
    {
      name: 'Should_Pass_When_MatchNoneSucceedsWithAFallback',
      code: `
        import { Effect, Option } from 'effect'
        export const program = Effect.flatMap(Effect.serviceOption(T), Option.match({
          onNone: () => Effect.succeed(defaultValue),
          onSome: Effect.succeed,
        }))
      `,
    },
    {
      name: 'Should_Pass_When_MatchNoneSkipsWithVoid',
      code: `
        import { Effect, Option } from 'effect'
        export const program = Effect.flatMap(Effect.serviceOption(T), Option.match({
          onNone: () => Effect.void,
          onSome: Effect.succeed,
        }))
      `,
    },
    {
      name: 'Should_Pass_When_DefectIsReachableOnlyInOnSome',
      code: `
        import { Effect, Option } from 'effect'
        export const program = Effect.flatMap(Effect.serviceOption(T), Option.match({
          onNone: () => Effect.succeed(0),
          onSome: () => Effect.die('present branch'),
        }))
      `,
    },
    {
      name: 'Should_Pass_When_DefectElsewhereInTheFunctionIsUnrelated',
      code: `
        import { Effect, Option } from 'effect'
        export const program = Effect.gen(function*() {
          const v = yield* Effect.serviceOption(T)
          const missing = Option.getOrElse(v, () => 0)
          if (missing < 0) return yield* Effect.die('negative')
          return missing
        })
      `,
    },
    {
      name: 'Should_Pass_When_A_Local_Function_Is_Named_ServiceOption',
      code: `
        const serviceOption = (tag: unknown) => tag
        export const program = serviceOption(T)
      `,
    },
    {
      name: 'Should_Pass_When_A_Local_Effect_Binding_Shadows_The_Import',
      code: `
        import { Effect } from 'effect'
        const shadow = { serviceOption: (tag: unknown) => tag, die: (message: string) => message }
        export const program = shadow.serviceOption(T)
      `,
    },
    {
      name: 'Should_Pass_When_TheServiceIsRequiredWithYieldStarTag',
      code: `
        import { Effect } from 'effect'
        export const program = Effect.gen(function*() {
          const t = yield* T
          if (Math.random() < 0) return yield* Effect.die('unrelated')
          return t
        })
      `,
    },
    {
      name: 'Should_Pass_When_TheFallbackObjectHoldsADyingMethod',
      code: `
        import { Effect, Option } from 'effect'
        export const program = Effect.flatMap(Effect.serviceOption(T), Option.match({
          onNone: () => Effect.succeed({ op: () => Effect.die('nested') }),
          onSome: Effect.succeed,
        }))
      `,
    },
    {
      name: 'Should_Pass_When_TheNoneSideOfTheNarrowingReturns',
      code: `
        import { Effect, Option } from 'effect'
        export const program = Effect.gen(function*() {
          const v = yield* Effect.serviceOption(T)
          if (Option.isNone(v)) return fallback
          return yield* Effect.die('unreachable on None')
        })
      `,
    },
  ],
  invalid: [
    {
      name: 'Should_Report_When_ATapStepPrecedesTheConsumingStep',
      code: `
        import { Effect, Option } from 'effect'
        export const program = Effect.serviceOption(T).pipe(
          Effect.tap(Effect.log),
          Effect.flatMap((o) => Effect.succeed(Option.getOrThrow(o))),
        )
      `,
      errors: [reported('T', 'Effect.serviceOption(T)', 'Option.getOrThrow', 'T')],
    },
    {
      name: 'Should_Report_When_AHandlerIgnoresItsParameterAndDies',
      code: `
        import { Effect } from 'effect'
        export const program = Effect.flatMap(Effect.serviceOption(T), (_) => Effect.die('m'))
      `,
      errors: [reported('T', 'Effect.serviceOption(T)', 'Effect.die', 'T')],
    },
    {
      name: 'Should_Report_When_ATracedEffectFnHandlerDiesOnNone',
      code: `
        import { Effect, Option } from 'effect'
        export const program = Effect.flatMap(Effect.serviceOption(T), Effect.fn('read')(function*(o) {
          if (Option.isNone(o)) return yield* Effect.die('m')
          return o.value
        }))
      `,
      errors: [reported('T', 'Effect.serviceOption(T)', 'Effect.die', 'T')],
    },
    {
      name: 'Should_Report_When_APipeFunctionEndsInOrDie',
      code: `
        import { Effect, pipe } from 'effect'
        export const program = pipe(Effect.serviceOption(T), Effect.flatMap(Effect.fromOption), Effect.orDie)
      `,
      errors: [reported('T', 'Effect.serviceOption(T)', 'Effect.orDie', 'T')],
    },
    {
      name: 'Should_Report_When_EffectPipeFeedsTheBoundOptionToGetOrThrow',
      code: `
        import { Effect, Option } from 'effect'
        export const program = Effect.gen(function*() {
          const v = yield* Effect.serviceOption(T)
          return Effect.pipe(v, Option.getOrThrow)
        })
      `,
      errors: [reported('T', 'Effect.serviceOption(T)', 'Option.getOrThrow', 'yield* T')],
    },
    {
      name: 'Should_Report_When_AnAsAssertionSitsBetweenTheReadAndItsNarrowing',
      code: `
        import { Effect, Option } from 'effect'
        export const program = Effect.gen(function*() {
          const v = (yield* Effect.serviceOption(T)) as Option.Option<Svc>
          if (Option.isNone(v)) return yield* Effect.die('m')
          return v.value
        })
      `,
      errors: [reported('T', 'Effect.serviceOption(T)', 'Effect.die', 'yield* T')],
    },
    {
      name: 'Should_Report_When_AHandlerWithNoParameterDies',
      code: `
        import { Effect } from 'effect'
        export const program = Effect.flatMap(Effect.serviceOption(T), () => Effect.die('m'))
      `,
      errors: [reported('T', 'Effect.serviceOption(T)', 'Effect.die', 'T')],
    },
    {
      name: 'Should_Report_When_TheElseOfAnIsNoneConjunctionDies',
      code: `
        import { Effect, Option } from 'effect'
        export const program = Effect.gen(function*() {
          const v = yield* Effect.serviceOption(T)
          if (Option.isNone(v) && ready) { return 0 } else { return yield* Effect.die('m') }
        })
      `,
      errors: [reported('T', 'Effect.serviceOption(T)', 'Effect.die', 'yield* T')],
    },
    {
      name: 'Should_Report_When_AE1_MatchNoneDies',
      code: `
        import { Effect, Option } from 'effect'
        export const withService = <A>(e: Effect.Effect<A>) => Effect.flatMap(
          Effect.serviceOption(T),
          Option.match({
            onNone: () => Effect.die(new Error('missing')),
            onSome: (t) => Effect.provideService(e, T, t),
          }),
        )
      `,
      errors: [reported('T', 'Effect.serviceOption(T)', 'Effect.die', 'T')],
    },
    {
      name: 'Should_Report_When_AE2_TheReadIsAtModuleScope',
      code: `
        import { Effect, Option } from 'effect'
        export const runId = Effect.flatMap(Effect.serviceOption(W), Option.match({
          onNone: () => Effect.die('m'),
          onSome: (w) => Effect.succeed(w.id),
        }))
      `,
      errors: [reported('W', 'Effect.serviceOption(W)', 'Effect.die', 'W')],
    },
    {
      name: 'Should_Report_When_AE3_GetOrThrowUnwrapsTheRead',
      code: `
        import { Effect, Option } from 'effect'
        export const value = Effect.map(Effect.serviceOption(T), Option.getOrThrow)
      `,
      errors: [reported('T', 'Effect.serviceOption(T)', 'Option.getOrThrow', 'T')],
    },
    {
      name: 'Should_Report_When_AE6_RenamingTheFunctionKeepsTheVerdict',
      code: `
        import { Effect, Option } from 'effect'
        const renamedHelper = <A>(e: Effect.Effect<A>) => Effect.flatMap(
          Effect.serviceOption(T),
          Option.match({
            onNone: () => Effect.die(new Error('x')),
            onSome: (t) => Effect.provideService(e, T, t),
          }),
        )
      `,
      errors: [reported('T', 'Effect.serviceOption(T)', 'Effect.die', 'T')],
    },
    {
      name: 'Should_Report_When_AE8_TheBoundNoneBranchDies',
      code: `
        import { Effect, Option } from 'effect'
        export const program = Effect.gen(function*() {
          const v = yield* Effect.serviceOption(T)
          if (Option.isNone(v)) return yield* Effect.die('m')
          return v
        })
      `,
      errors: [{
        message:
          'A defect on a missing service is forbidden. Expected: T in the requirement type, or a fallback, a skip or Effect.fail on None. Actual: Effect.serviceOption(T) reaches Effect.die on None. Fix: yield* T.',
      }],
    },
    {
      name: 'Should_Report_When_AE9_A_GuardedDefectInTheNoneBranch',
      code: `
        import { Effect, Option } from 'effect'
        export const program = (allowUnwired: boolean, fallback: number) => Effect.gen(function*() {
          const v = yield* Effect.serviceOption(T)
          if (Option.isNone(v)) {
            if (!allowUnwired) return yield* Effect.die('m')
            return fallback
          }
          return v
        })
      `,
      errors: [reported('T', 'Effect.serviceOption(T)', 'Effect.die', 'yield* T')],
    },
    {
      name: 'Should_Report_When_AE10_FailCauseOfCauseDie',
      code: `
        import { Effect, Option } from 'effect'
        import { die } from 'effect/Cause'
        export const program = Effect.flatMap(Effect.serviceOption(T), Option.match({
          onNone: () => Effect.failCause(die('m')),
          onSome: Effect.succeed,
        }))
      `,
      errors: [reported('T', 'Effect.serviceOption(T)', 'Effect.failCause', 'T')],
    },
    {
      name: 'Should_Report_When_TheOnNoneBlockThrows',
      code: `
        import { Effect, Option } from 'effect'
        export const program = Effect.flatMap(Effect.serviceOption(T), Option.match({
          onNone: () => { throw new Error('m') },
          onSome: Effect.succeed,
        }))
      `,
      errors: [reported('T', 'Effect.serviceOption(T)', 'throw', 'T')],
    },
    {
      name: 'Should_Report_When_GetOrThrowWithConsumesAnInlineRead',
      code: `
        import { Effect, Option } from 'effect'
        export const program = Effect.gen(function*() {
          return Option.getOrThrowWith(yield* Effect.serviceOption(T), () => new Error('m'))
        })
      `,
      errors: [reported('T', 'Effect.serviceOption(T)', 'Option.getOrThrowWith', 'yield* T')],
    },
    {
      name: 'Should_Report_When_A_HandlerParamFallsBackToADefect',
      code: `
        import { Effect, Option } from 'effect'
        export const program = Effect.flatMap(Effect.serviceOption(T), (o) => Option.getOrElse(o, () => Effect.die('m')))
      `,
      errors: [reported('T', 'Effect.serviceOption(T)', 'Effect.die', 'T')],
    },
    {
      name: 'Should_Report_When_OrDieWrapsTheFromOptionOfTheRead',
      code: `
        import { Effect } from 'effect'
        export const program = Effect.serviceOption(T).pipe(Effect.flatMap(Effect.fromOption), Effect.orDie)
      `,
      errors: [reported('T', 'Effect.serviceOption(T)', 'Effect.orDie', 'T')],
    },
    {
      name: 'Should_Report_When_AE1_IsWrittenWithANamespaceImportFromEffectEffect',
      code: `
        import * as Effect from 'effect/Effect'
        import { Option } from 'effect'
        export const withService = <A>(e: Effect.Effect<A>) => Effect.flatMap(
          Effect.serviceOption(T),
          Option.match({
            onNone: () => Effect.die(new Error('missing')),
            onSome: (t) => Effect.provideService(e, T, t),
          }),
        )
      `,
      errors: [reported('T', 'Effect.serviceOption(T)', 'Effect.die', 'T')],
    },
    {
      name: 'Should_Report_When_AE1_IsWrittenWithAnAliasedEffect',
      code: `
        import { Effect as E, Option } from 'effect'
        export const withService = <A>(e: E.Effect<A>) => E.flatMap(
          E.serviceOption(T),
          Option.match({
            onNone: () => E.die(new Error('missing')),
            onSome: (t) => E.provideService(e, T, t),
          }),
        )
      `,
      errors: [reported('T', 'E.serviceOption(T)', 'E.die', 'T')],
    },
    {
      name: 'Should_Report_When_StatementsAfterAnExitingSomeIfReachTheDefect',
      code: `
        import { Effect, Option } from 'effect'
        export const program = (fast: boolean) => Effect.gen(function*() {
          const v = yield* Effect.serviceOption(T)
          if (Option.isSome(v)) {
            if (fast) return 1
          }
          return yield* Effect.die('m')
        })
      `,
      errors: [reported('T', 'Effect.serviceOption(T)', 'Effect.die', 'yield* T')],
    },
    {
      name: 'Should_Report_When_AndThenAppliesTheMatch',
      code: `
        import { Effect, Option } from 'effect'
        export const program = Effect.andThen(Effect.serviceOption(T), Option.match({
          onNone: () => Effect.die('m'),
          onSome: (t) => Effect.succeed(t),
        }))
      `,
      errors: [reported('T', 'Effect.serviceOption(T)', 'Effect.die', 'T')],
    },
    {
      name: 'Should_Report_When_TheReadIsStoredBeforeTheFlatMap',
      code: `
        import { Effect, Option } from 'effect'
        export const program = () => {
          const r = Effect.serviceOption(T)
          return Effect.flatMap(r, Option.match({
            onNone: () => Effect.die('m'),
            onSome: Effect.succeed,
          }))
        }
      `,
      errors: [reported('T', 'Effect.serviceOption(T)', 'Effect.die', 'T')],
    },
    {
      name: 'Should_Report_When_PipeFromEffectCarriesTheMatch',
      code: `
        import { Effect, Option, pipe } from 'effect'
        export const program = pipe(Effect.serviceOption(T), Effect.flatMap(Option.match({
          onNone: () => Effect.die('m'),
          onSome: Effect.succeed,
        })))
      `,
      errors: [reported('T', 'Effect.serviceOption(T)', 'Effect.die', 'T')],
    },
    {
      name: 'Should_Report_When_TheMatchIsAppliedToAnInlineRead',
      code: `
        import { Effect, Option } from 'effect'
        export const program = Effect.gen(function*() {
          return Option.match({
            onNone: () => Effect.die('m'),
            onSome: Effect.succeed,
          })(yield* Effect.serviceOption(T))
        })
      `,
      errors: [reported('T', 'Effect.serviceOption(T)', 'Effect.die', 'yield* T')],
    },
    {
      name: 'Should_Report_When_OrDieWrapsTheFlatMappedFromOption',
      code: `
        import { Effect } from 'effect'
        export const program = Effect.orDie(Effect.flatMap(Effect.serviceOption(T), Effect.fromOption(() => new Error('m'))))
      `,
      errors: [reported('T', 'Effect.serviceOption(T)', 'Effect.orDie', 'T')],
    },
    {
      name: 'Should_Report_When_OrDieFollowsTheFromOptionOfABoundRead',
      code: `
        import { Effect, Option } from 'effect'
        export const program = Effect.gen(function*() {
          const v = yield* Effect.serviceOption(T)
          return yield* Effect.fromOption(v).pipe(Effect.orDie)
        })
      `,
      errors: [reported('T', 'Effect.serviceOption(T)', 'Effect.orDie', 'yield* T')],
    },
    {
      name: 'Should_Report_When_OnNoneRunsAnEffectGenThatDies',
      code: `
        import { Effect, Option } from 'effect'
        export const program = Effect.flatMap(Effect.serviceOption(T), Option.match({
          onNone: () => Effect.gen(function*() {
            yield* Effect.die('m')
          }),
          onSome: Effect.succeed,
        }))
      `,
      errors: [reported('T', 'Effect.serviceOption(T)', 'Effect.die', 'T')],
    },
    {
      name: 'Should_Report_When_TheReadSpansSeveralLinesAndTheMessageStaysOneLine',
      code: `
        import { Effect, Option } from 'effect'
        export const program = Effect.flatMap(
          Effect.serviceOption(
            T
          ),
          Option.match({
            onNone: () => Effect.die('m'),
            onSome: Effect.succeed,
          }),
        )
      `,
      errors: [{
        message:
          'A defect on a missing service is forbidden. Expected: T in the requirement type, or a fallback, a skip or Effect.fail on None. Actual: Effect.serviceOption( T ) reaches Effect.die on None. Fix: T.',
      }],
    },
    {
      name: 'Should_Report_When_ANonExitingNoneBranchFallsThroughToADefect',
      code: `
        import { Effect, Option } from 'effect'
        export const program = Effect.gen(function*() {
          const v = yield* Effect.serviceOption(T)
          if (Option.isNone(v)) {
            yield* Effect.logWarning('missing')
          }
          yield* Effect.die('m')
        })
      `,
      errors: [reported('T', 'Effect.serviceOption(T)', 'Effect.die', 'yield* T')],
    },
    {
      name: 'Should_Report_When_OnNoneIsAnEffectFnGenerator',
      code: `
        import { Effect, Option } from 'effect'
        export const program = Effect.flatMap(Effect.serviceOption(T), Option.match({
          onNone: Effect.fn(function*() {
            yield* Effect.die('m')
          }),
          onSome: Effect.succeed,
        }))
      `,
      errors: [reported('T', 'Effect.serviceOption(T)', 'Effect.die', 'T')],
    },
  ],
})

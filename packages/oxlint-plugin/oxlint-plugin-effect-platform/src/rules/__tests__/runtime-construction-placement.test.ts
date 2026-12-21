import { RuleTester } from 'oxlint/plugins-dev'
import * as vitest from 'vitest'

import {
  EAGER_CONSTRUCTION_ACTUAL,
  EAGER_CONSTRUCTION_EXPECTED,
  EAGER_CONSTRUCTION_FIX,
  MAKE_MEMBER,
  MANAGED_RUNTIME_NAMESPACE,
  WIRING_PER_CALL_ACTUAL,
  WIRING_PER_CALL_EXPECTED,
  WIRING_PER_CALL_FIX,
} from '../runtime-construction-placement.config.js'
import { runtimeConstructionPlacement } from '../runtime-construction-placement.js'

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

const MANAGED_RUNTIME_MAKE = `${MANAGED_RUNTIME_NAMESPACE}.${MAKE_MEMBER}`

const wiringPerCall = (name: string) => ({
  messageId: 'wiringPerCall',
  data: {
    name,
    expected: WIRING_PER_CALL_EXPECTED,
    actual: WIRING_PER_CALL_ACTUAL,
    fix: WIRING_PER_CALL_FIX,
  },
})

const eagerConstruction = {
  messageId: 'eagerConstruction',
  data: {
    name: MANAGED_RUNTIME_MAKE,
    expected: EAGER_CONSTRUCTION_EXPECTED,
    actual: EAGER_CONSTRUCTION_ACTUAL,
    fix: EAGER_CONSTRUCTION_FIX,
  },
} as const

ruleTester.run('runtime-construction-placement', runtimeConstructionPlacement, {
  valid: [
    {
      name: 'Should_Pass_When_TheBootstrapClosureMakesTheRuntimeLazily',
      code: `import { ManagedRuntime } from 'effect'

let runtime
export const getRuntime = () => (runtime ??= ManagedRuntime.make(AppLive))`,
      filename: 'src/AppRuntime.ts',
    },
    {
      name: 'Should_Pass_When_TheMemoizedThunkIsReturnedFromAnInvokedFactory',
      code: `import { ManagedRuntime } from 'effect'

export const getRuntime = (() => {
  let runtime
  return () => (runtime ??= ManagedRuntime.make(AppLive))
})()`,
      filename: 'src/AppRuntime.ts',
    },
    {
      name: 'Should_Pass_When_TheDynamicImportBootstrapMakesTheRuntime',
      code: `import { ManagedRuntime } from 'effect'

export const runtime = import('./AppLive.js').then((module) => ManagedRuntime.make(module.AppLive))`,
      filename: 'src/AppRuntime.ts',
    },
    {
      name: 'Should_Pass_When_TheModuleScopeGraphProvidesTheLayer',
      code: `import { Layer } from 'effect'

export const configured = Layer.provide(programLayer, baseLayer)`,
      filename: 'src/AppLive.ts',
    },
    {
      name: 'Should_Pass_When_TheBootstrapClosureProvidesTheLayerGraph',
      code: `import { Layer } from 'effect'
import { ManagedRuntime } from 'effect'

let runtime
export const getRuntime = () => (runtime ??= ManagedRuntime.make(Layer.provide(AppLive, baseLayer)))`,
      filename: 'src/AppRuntime.ts',
    },
    {
      name: 'Should_Pass_When_TheEffectIsRunInsideAFunction',
      code: `import { Effect } from 'effect'

export const handler = (input) => Effect.flatMap(read(input), write)`,
      filename: 'src/Output.ts',
    },
    {
      name: 'Should_Pass_When_TheEffectIsYieldedInsideAnEffectGen',
      code: `import { Effect } from 'effect'

export const program = Effect.gen(function* () {
  const result = yield* read(command)
  return result
})`,
      filename: 'src/program.ts',
    },
    {
      name: 'Should_Pass_When_TheLayerNamespaceComesFromAnotherModule',
      code: `import { Layer } from './ledger-layer.js'

export function build(context) {
  return Layer.provide(programLayer, context)
}`,
      filename: 'src/ledger.ts',
    },
    {
      name: 'Should_Pass_When_TheLayerNamespaceComesFromAnotherModule',
      code: `import { Layer } from './layer-kit.js'

export function build(base) {
  return Layer.provide(AppLive, base)
}`,
      filename: 'src/ledger.ts',
    },
    {
      name: 'Should_Pass_When_TheMemberIsNotATrackedConstructor',
      code: `import { Layer } from 'effect'

export function build(base) {
  return Layer.mergeAll(base, other)
}`,
      filename: 'src/AppLive.ts',
    },
    {
      name: 'Should_Pass_When_TheComputedMemberIsAVariable',
      code: `import { Layer } from 'effect'

export function build(provide) {
  return Layer[provide](programLayer, ledgerLayer)
}`,
      filename: 'src/ledger.ts',
    },
    {
      name: 'Should_Pass_When_TheReceiverIsNotANamespaceBinding',
      code: `import { Effect } from 'effect'

export function build() {
  return Effect.provide(program, context)
}`,
      filename: 'src/ledger.ts',
    },
    {
      name: 'Should_Pass_When_ATestFileDefersItsRuntimeToAModuleScopeThunk',
      code: `import { ManagedRuntime } from 'effect'

let runtime
const getRuntime = () => (runtime ??= ManagedRuntime.make(AppLive))

test('verdicts', () => getRuntime().runPromise(verdict()))`,
      filename: 'src/verdict.integration.test.ts',
    },
    {
      name: 'Should_Pass_When_AConstructionIsAProbeInATypeTestFile',
      code: `import { ManagedRuntime } from 'effect'

expect(ManagedRuntime.make(AppLive)).type.toBe<ManagedRuntime.ManagedRuntime<AppLive, never>>()`,
      filename: '/repo/pkg/test-types/Cell.tst.ts',
    },
    {
      name: 'Should_Ignore_When_APackageRootHookComposesAtModuleScope',
      code: `import { ManagedRuntime } from 'effect'

const runtime = ManagedRuntime.make(AppLive)

runtime.runPromise(program)`,
      filename: 'global-setup.ts',
    },
    {
      name: 'Should_Ignore_When_APackageRootSetupFileComposesAtModuleScope',
      code: `import { ManagedRuntime } from 'effect'

const runtime = ManagedRuntime.make(AppLive)`,
      filename: 'vitest.setup.ts',
    },
    {
      name: 'Should_Ignore_When_APackageRootScriptWiresInsideAFunction',
      code: `import { ManagedRuntime } from 'effect'

export const boot = () => ManagedRuntime.make(AppLive)`,
      filename: 'tools/build.ts',
    },
    {
      name: 'Should_Pass_When_TheProcessEntryComposesAtModuleScope',
      code: `import { ManagedRuntime } from 'effect'

const runtime = ManagedRuntime.make(AppLive)

runtime.runPromise(program)`,
      filename: '/repo/pkg/src/main.ts',
    },
    {
      name: 'Should_Pass_When_TheFactoryHandsTheProvidedEffectToItsReturnedClosures',
      code: `import { Effect } from 'effect'

export const makeCheckerService = (deps) => {
  const verify = Effect.provide(check, deps.context)
  return { check: (mutants) => verify(mutants) }
}`,
      filename: 'src/Checker.ts',
    },
    {
      // Providing a context built once at the composition root constructs no runtime.
      name: 'Should_Pass_When_TheEffectContextIsBoundInsideAFunction',
      code: `import { Effect } from 'effect'

export function build(context) {
  return Effect.provide(program, context)
}`,
      filename: 'src/ledger.ts',
    },
    {
      // Composing a Layer builds nothing: `provide`, `provideMerge` and `merge` are
      // descriptions alike, and the runtime that builds them is what the rule judges.
      name: 'Should_Pass_When_TheLayerIsProvidedInsideAFunctionDeclaration',
      code: `import { Layer } from 'effect'

export function build(base) {
  return Layer.provide(AppLive, base)
}`,
      filename: 'src/AppLive.ts',
    },
  ],
  invalid: [
    {
      name: 'Should_Report_When_TheRuntimeIsMadeInsideAFunctionDeclaration',
      code: `import { ManagedRuntime } from 'effect'

export function handle(request) {
  const runtime = ManagedRuntime.make(AppLive)
  return runtime.runPromise(serve(request))
}`,
      filename: 'src/Handler.ts',
      errors: [wiringPerCall(MANAGED_RUNTIME_MAKE)],
    },
    {
      // Kills the mutant that exempts every module-scope binding initializer.
      name: 'Should_Report_When_TheRuntimeIsMadeAtModuleScope',
      code: `import { ManagedRuntime } from 'effect'

export const runtime = ManagedRuntime.make(AppLive)`,
      filename: 'src/AppRuntime.ts',
      errors: [eagerConstruction],
    },
    {
      // Kills the mutant that inspects only module-scope declarator initializers.
      name: 'Should_Report_When_TheRuntimeIsMadeInAModuleScopeExpressionStatement',
      code: `import { ManagedRuntime } from 'effect'

await ManagedRuntime.make(AppLive)`,
      filename: 'src/AppRuntime.ts',
      errors: [eagerConstruction],
    },
    {
      // Kills the mutant that resolves by identifier text: an alias is still the
      // package's `ManagedRuntime` export.
      name: 'Should_Report_When_TheAliasedImportMakesTheRuntimeInsideAFunction',
      code: `import { ManagedRuntime as Managed } from 'effect'

export function boot() {
  return Managed.make(AppLive)
}`,
      filename: 'src/boot.ts',
      errors: [wiringPerCall(MANAGED_RUNTIME_MAKE)],
    },
    {
      // Kills the mutant that resolves only a direct import binding and misses a
      // member taken off the package namespace.
      name: 'Should_Report_When_TheNamespaceImportMakesTheRuntimeInsideAFunction',
      code: `import * as Eff from 'effect'

export function build() {
  return Eff.ManagedRuntime.make(AppLive)
}`,
      filename: 'src/boot.ts',
      errors: [wiringPerCall(MANAGED_RUNTIME_MAKE)],
    },
    {
      // Kills the mutant that drops the string arm of the imported name. The arm now lives
      // in the shared import-origin resolver, graded through this suite (IO4).
      name: 'Should_Report_When_TheStringNamedImportMakesTheRuntime',
      code: `import { 'ManagedRuntime' as Managed } from 'effect'

export function boot() {
  return Managed.make(AppLive)
}`,
      filename: 'src/boot.ts',
      errors: [wiringPerCall(MANAGED_RUNTIME_MAKE)],
    },
    {
      // Kills the mutant that resolves imports but not a module-scope alias of one.
      name: 'Should_Report_When_TheModuleScopeAliasMakesTheRuntime',
      code: `import { ManagedRuntime } from 'effect'

const Runtime = ManagedRuntime

export function boot() {
  return Runtime.make(AppLive)
}`,
      filename: 'src/boot.ts',
      errors: [wiringPerCall(MANAGED_RUNTIME_MAKE)],
    },
    {
      // Kills the mutant that reads only the non-computed property position.
      name: 'Should_Report_When_TheComputedStaticMemberMakesTheRuntime',
      code: `import { ManagedRuntime } from 'effect'

export function boot() {
  return ManagedRuntime['make'](AppLive)
}`,
      filename: 'src/boot.ts',
      errors: [wiringPerCall(MANAGED_RUNTIME_MAKE)],
    },
    {
      // Kills the mutant that exempts every module-scope closure: a closure handed
      // to a module-scope call is not the deferred bootstrap binding.
      name: 'Should_Report_When_TheRuntimeIsMadeInAModuleScopeCallbackArgument',
      code: `import { ManagedRuntime } from 'effect'

let runtime
beforeEach(() => {
  runtime = ManagedRuntime.make(AppLive)
})`,
      filename: 'src/verdict.integration.test.ts',
      errors: [wiringPerCall(MANAGED_RUNTIME_MAKE)],
    },
    {
      name: 'Should_Report_When_ATestFileBuildsTheRuntimePerTest',
      code: `import { ManagedRuntime } from 'effect'

test('serves one request', () => {
  const runtime = ManagedRuntime.make(AppLive)
  return runtime.runPromise(serve())
})`,
      filename: 'src/verdict.integration.test.ts',
      errors: [wiringPerCall(MANAGED_RUNTIME_MAKE)],
    },
    {
      // Kills the mutant that inspects only function declarations and arrows.
      name: 'Should_Report_When_TheRuntimeIsMadeInsideAMethodBody',
      code: `import { ManagedRuntime } from 'effect'

export class Boot {
  start() {
    return ManagedRuntime.make(AppLive)
  }
}`,
      filename: 'src/boot.ts',
      errors: [wiringPerCall(MANAGED_RUNTIME_MAKE)],
    },
    {
      name: 'Should_Report_When_ATestFileComposesAtModuleScope',
      code: `import { ManagedRuntime } from 'effect'

const runtime = ManagedRuntime.make(AppLive)`,
      filename: 'src/AppRuntime.test.ts',
      errors: [eagerConstruction],
    },
    {
      name: 'Should_Report_When_TheDynamicImportDestructuringComposesAtModuleScope',
      code: `const { ManagedRuntime } = await import('effect')

const runtime = ManagedRuntime.make(AppLive)`,
      filename: 'src/AppRuntime.ts',
      errors: [eagerConstruction],
    },
    {
      name: 'Should_Report_When_TheDynamicImportDestructuringComposesInsideAFunction',
      code: `export async function handle(request) {
  const { ManagedRuntime } = await import('effect')
  const runtime = ManagedRuntime.make(AppLive)
  return runtime.runPromise(serve(request))
}`,
      filename: 'src/Handler.ts',
      errors: [wiringPerCall(MANAGED_RUNTIME_MAKE)],
    },
    {
      name: 'Should_Report_When_TheDeferredClosureNeverMemoizes',
      code: `import { ManagedRuntime } from 'effect'

export const getRuntime = () => ManagedRuntime.make(AppLive)`,
      filename: 'src/AppRuntime.ts',
      errors: [wiringPerCall(MANAGED_RUNTIME_MAKE)],
    },
    {
      name: 'Should_Report_When_TheDeclaratorBindingIsConsumedWithoutNestedCapture',
      code: `import { ManagedRuntime } from 'effect'

export const handle = (request) => {
  const runtime = ManagedRuntime.make(AppLive)
  return runtime.runPromise(serve(request))
}`,
      filename: 'src/Handler.ts',
      errors: [wiringPerCall(MANAGED_RUNTIME_MAKE)],
    },
    {
      // A local the returned closures capture is no memo: each call of the factory
      // builds another runtime that nothing finalizes.
      name: 'Should_Report_When_AFactoryCapturesAFreshRuntimeInItsReturnedClosures',
      code: `import { ManagedRuntime } from 'effect'

export const toolsOf = (host) => {
  const runtime = ManagedRuntime.make(toolLayerOf(host))
  return { run: (effect) => runtime.runPromise(effect) }
}`,
      filename: 'src/tools.ts',
      errors: [wiringPerCall(MANAGED_RUNTIME_MAKE)],
    },
  ],
})

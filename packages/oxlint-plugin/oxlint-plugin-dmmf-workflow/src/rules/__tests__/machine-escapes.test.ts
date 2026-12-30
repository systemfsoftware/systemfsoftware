import { RuleTester } from 'oxlint/plugins-dev'
import * as vitest from 'vitest'

import { ACTUAL as DISCARDED, EXPECTED as USED, FIX as USE } from '../decision-answer-is-used.config.js'
import { decisionAnswerIsUsed } from '../decision-answer-is-used.js'
import { ACTUAL as SWALLOWED, EXPECTED as NAMED, FIX as NAME } from '../machine-decide-names-every-case.config.js'
import { machineDecideNamesEveryCase } from '../machine-decide-names-every-case.js'
import { makeBodyPurity } from '../make-body-purity.js'
import * as Work from '../work-belongs-to-ports.config.js'
import { workBelongsToPorts } from '../work-belongs-to-ports.js'

RuleTester.it = vitest.it
RuleTester.itOnly = vitest.it.only
RuleTester.describe = vitest.describe

const ruleTester = new RuleTester({ languageOptions: { parserOptions: { lang: 'ts' } } })

const IMPORTS = `import { Machine } from '@systemfsoftware/effect-machine'
import { Effect, Layer, Match, Schema, Stream } from 'effect'
import { Answer, Charged, Order, Orders, Outcome, Paid, Refused, State } from './states.js'
`

const SOURCE = `class Source extends Machine.Service<Source, {
  readonly read: (id: string) => Effect.Effect<string>
}>()('shop/Source') {}
`

const run = (name: string) => ({
  messageId: 'startedByHand',
  data: { name, expected: Work.RUN_EXPECTED, actual: Work.RUN_ACTUAL, fix: Work.RUN_FIX },
})
const work = (name: string) => ({
  messageId: 'workOutsideAService',
  data: { name, expected: Work.WORK_EXPECTED, actual: Work.WORK_ACTUAL, fix: Work.WORK_FIX },
})
const catchAll = (name: string) => ({
  messageId: 'catchAll',
  data: { name, expected: NAMED, actual: SWALLOWED, fix: NAME },
})
const discarded = (name: string) => ({
  messageId: 'discarded',
  data: { name, expected: USED, actual: DISCARDED, fix: USE },
})
const WORK_PRELUDE = `${IMPORTS}const Polling = Schema.TaggedStruct('Polling', {})
const Waiting = Schema.TaggedStruct('Waiting', {})
const Served = Schema.TaggedStruct('Served', {})
const Jobs = { Served, TimedOut: Schema.TaggedStruct('TimedOut', {}) }
const workflow = { decide: (answer: unknown) => answer }
`

const workWithHandlers = (
  handlers: string,
  extra = '',
  command = '(_state: unknown, answer: unknown) => answer',
  run = '() => Effect.succeed(Served.make({}))',
): string =>
  `${WORK_PRELUDE}${extra}
export const polling = Machine.work(Polling, {
  run: ${run},
  answer: Served,
  within: () => 1000,
  decide: {
    workflow,
    command: ${command},
  },
  on: ${handlers},
})`

const waitWithHandlers = (handlers: string, extra = ''): string =>
  `${WORK_PRELUDE}${extra}
export const waiting = Machine.wait(Waiting, {
  signals: [],
  within: () => 1000,
  on: ${handlers},
})`

ruleTester.run('work-belongs-to-ports', workBelongsToPorts, {
  valid: [
    {
      name: 'Should_Accept_OutsideWork_InsideAMachineServiceLayer',
      code: `${IMPORTS}${SOURCE}export const live = Source.layer({
  read: (id) => Effect.tryPromise(() => fetch('/read/' + id)),
})`,
    },
    {
      name: 'Should_Accept_OutsideWork_InAHelperOfAMachineServiceLayer',
      code: `${IMPORTS}${SOURCE}const read = (id: string) => Effect.tryPromise(() => fetch('/read/' + id))
export const live = Source.layer({ read })`,
    },
    {
      name: 'Should_Accept_OutsideWork_InAPrivateHelperChainOnlyTheLayerUses',
      code: `${IMPORTS}${SOURCE}const read = (id: string) => fetch('/read/' + id)
const load = (id: string) => read(id)
export const live = Source.layer({ read: load })`,
    },
    {
      name: 'Should_Accept_OutsideWork_InAConstObjectGivenToAMachineServiceLayer',
      code: `${IMPORTS}${SOURCE}const live = { read: (id: string) => Effect.tryPromise(() => fetch('/x' + id)) }
export const source = Source.layer(live)`,
    },
    {
      name: 'Should_Accept_AWait_InsideAMachineServiceLayer',
      code: `${IMPORTS}${SOURCE}export const live = Source.layer({
  read: () => Effect.sleep('1 second').pipe(Effect.as('ok')),
})`,
    },
    {
      name: 'Should_Accept_ARenamedMachineImport_ForItsServiceLayer',
      code: `import { Machine as M } from '@systemfsoftware/effect-machine'
import { Effect } from 'effect'
class Source extends M.Service<Source, {
  readonly read: (id: string) => Effect.Effect<string>
}>()('shop/Source') {}
export const live = Source.layer({ read: (id) => Effect.tryPromise(() => fetch('/x' + id)) })`,
    },
    {
      name: 'Should_Accept_AClassExpressionService_ForItsLayer',
      code: `import { Machine } from '@systemfsoftware/effect-machine'
import { Effect } from 'effect'
const Source = class extends Machine.Service<Source, {
  readonly read: () => Effect.Effect<string>
}>()('shop/Source') {}
export const live = Source.layer({ read: () => Effect.tryPromise(() => fetch('/x')) })`,
    },
    {
      name: 'Should_Accept_ANamespacePackageImport_ForItsServiceLayer',
      code: `import * as EM from '@systemfsoftware/effect-machine'
import { Effect } from 'effect'
class Source extends EM.Machine.Service<Source, {
  readonly read: () => Effect.Effect<string>
}>()('shop/Source') {}
export const live = Source.layer({ read: () => Effect.tryPromise(() => fetch('/x')) })`,
    },
    {
      name: 'Should_Accept_AnAliasOfTheServiceClass_ForItsLayer',
      code: `${IMPORTS}${SOURCE}const Shop = Source
export const live = Shop.layer({ read: () => Effect.tryPromise(() => fetch('/x')) })`,
    },
    {
      name: 'Should_Ignore_ALocalFunctionNamedFetch',
      code: `const fetch = (id: string) => id
export const found = fetch('order-7')`,
    },
    {
      name: 'Should_Ignore_AMemberNamedLikeAnEffectRunner_OnAnotherValue',
      code: `import { app } from './app.js'
app.runPromise()`,
    },
    {
      name: 'Should_Ignore_AWait_InsideATestFile',
      filename: '/repo/pkg/src/work.test.ts',
      code: `export const load = (url: string) => fetch(url)`,
    },
    {
      name: 'Should_Ignore_AHelperUnderTests',
      filename: '/repo/pkg/tests/http-helper.ts',
      code: `export const load = (url: string) => fetch(url)`,
    },
    {
      name: 'Should_Ignore_AFileUnderFixtures',
      filename: '/repo/pkg/__fixtures__/http-fixture.ts',
      code: `export const load = (url: string) => fetch(url)`,
    },
    {
      name: 'Should_Ignore_OutsideWork_When_ThePackageDeclaresTheTestLibraryRole',
      filename: '/repo/pkg/src/kernel.ts',
      settings: { '@systemfsoftware/oxlint-plugin-test-discipline': { role: 'test-library' } },
      code: `${IMPORTS}${SOURCE}export const load = (url: string) => fetch(url)`,
    },
    {
      name: 'Should_Ignore_OutsideWork_When_ThePackageDeclaresTheVitestRunnerRole',
      filename: '/repo/pkg/src/engine.ts',
      settings: { '@systemfsoftware/oxlint-plugin-test-discipline': { role: 'vitest-runner' } },
      code: `${IMPORTS}${SOURCE}export const load = (url: string) => fetch(url)`,
    },
    {
      name: 'Should_Accept_ADirectFetch_InAFileWithoutAMachine',
      code: `export const load = (url: string) => fetch(url)`,
    },
    {
      name: 'Should_Accept_PromiseWrappers_WaitsAndTimers_InAFileWithoutAMachine',
      code: `import { Effect } from 'effect'
export const poll = Effect.promise(() => fetch('/report')).pipe(
  Effect.andThen(() => Effect.sleep(5000)),
  Effect.retry({ times: 3 }),
  Effect.timeout('10 seconds'),
)
export const later = () => {
  setTimeout(() => fetch('/tick'), 1000)
  setInterval(() => fetch('/tick'), 1000)
}`,
    },
    {
      name: 'Should_Accept_AStreamPoll_InAFileWithoutAMachine',
      code: `import { Stream } from 'effect'
export const checks = Stream.tick('5 seconds')`,
    },
    {
      name: 'Should_Accept_ADirectFetch_When_MachineIsImportedOnlyAsAType',
      code: `import type { Machine } from '@systemfsoftware/effect-machine'
export type Box = Machine.Service<unknown, { readonly read: () => unknown }>
export const load = (url: string) => fetch(url)`,
    },
    {
      name: 'Should_Accept_ADirectFetch_When_MachineSpecifierIsTypeOnly',
      code: `import { type Machine } from '@systemfsoftware/effect-machine'
export type Box = Machine.Service<unknown, { readonly read: () => unknown }>
export const load = (url: string) => fetch(url)`,
    },
  ],
  invalid: [
    {
      name: 'Should_Refuse_TheSameFetch_When_ThePackageDeclaresNoRole',
      filename: '/repo/pkg/src/kernel.ts',
      code: `${IMPORTS}${SOURCE}export const load = (url: string) => fetch(url)`,
      errors: [work('fetch')],
    },
    {
      name: 'Should_Refuse_a01_AHandWrittenPollLoop_ThatIgnoresTheLibrary',
      code: `import { Effect } from 'effect'
const poll = Effect.gen(function* () {
  while (true) {
    const answer = yield* Effect.promise(() => fetch('/report'))
    if (answer.ok) return answer
    yield* Effect.sleep(5000)
  }
})
await Effect.runPromise(poll)`,
      errors: [run('Effect.runPromise')],
    },
    {
      name: 'Should_Refuse_ADirectFetch_BesideAMachine',
      code: `${IMPORTS}${SOURCE}export const load = (url: string) => fetch(url)`,
      errors: [work('fetch')],
    },
    {
      name: 'Should_Refuse_AFetchReachedThroughTheGlobalObject',
      code: `${IMPORTS}${SOURCE}export const ask = (url: string) => globalThis.fetch(url)`,
      errors: [work('fetch')],
    },
    {
      name: 'Should_Refuse_AFetchReachedThroughWindowOrSelf',
      code: `${IMPORTS}${SOURCE}export const ask = (url: string) => window.fetch(url)
export const tell = (url: string) => self.fetch(url)`,
      errors: [work('fetch'), work('fetch')],
    },
    {
      name: 'Should_Refuse_AFetchKeptUnderAnotherName',
      code: `${IMPORTS}${SOURCE}const ask = fetch
export const report = (url: string) => ask(url)`,
      errors: [work('fetch')],
    },
    {
      name: 'Should_Refuse_ADestructuredFetch',
      code: `${IMPORTS}${SOURCE}const { fetch: ask } = globalThis
export const report = (url: string) => ask(url)`,
      errors: [work('fetch')],
    },
    {
      name: 'Should_Refuse_AShorthandDestructuredFetch',
      code: `${IMPORTS}${SOURCE}const { fetch } = window
export const report = (url: string) => fetch(url)`,
      errors: [work('fetch')],
    },
    {
      name: 'Should_Refuse_AFetchThroughAGlobalObjectAlias',
      code: `${IMPORTS}${SOURCE}const g = globalThis
export const report = (url: string) => g.fetch(url)`,
      errors: [work('fetch')],
    },
    {
      name: 'Should_Refuse_AFetchThroughAComputedGlobalMember',
      code: `${IMPORTS}${SOURCE}export const report = (url: string) => globalThis['fetch'](url)`,
      errors: [work('fetch')],
    },
    {
      name: 'Should_Refuse_AFetchInASameFileWrapper',
      code: `${IMPORTS}${SOURCE}const ask = (url: string) => fetch(url)
export const report = ask`,
      errors: [work('fetch')],
    },
    {
      name: 'Should_Refuse_Fetch_InAHelperReachableOutsideItsLayer',
      code: `${IMPORTS}${SOURCE}const read = () => fetch('/x')
export const live = Source.layer({ read })
export const outside = () => read()`,
      errors: [work('fetch')],
    },
    {
      name: 'Should_Refuse_Fetch_InAnExportedConstHelperGivenToALayer',
      code: `${IMPORTS}${SOURCE}export const read = () => fetch('/x')
export const live = Source.layer({ read })`,
      errors: [work('fetch')],
    },
    {
      name: 'Should_Refuse_Fetch_InAHelperExportedByName',
      code: `${IMPORTS}${SOURCE}const read = () => fetch('/x')
export const live = Source.layer({ read })
export { read }`,
      errors: [work('fetch')],
    },
    {
      name: 'Should_Refuse_AFetchReachedThroughTheNodeGlobalObject',
      code: `${IMPORTS}${SOURCE}export const ask = (url: string) => global.fetch(url)`,
      errors: [work('fetch')],
    },
    {
      name: 'Should_Refuse_AFetchImportedFromAPackage',
      code: `${IMPORTS}${SOURCE}import { fetch as go } from 'undici'
export const ask = (url: string) => go(url)`,
      errors: [work('fetch')],
    },
    {
      name: 'Should_Refuse_AFetchThroughANamespaceImport',
      code: `${IMPORTS}${SOURCE}import * as undici from 'undici'
export const ask = (url: string) => undici.fetch(url)`,
      errors: [work('fetch')],
    },
    {
      name: 'Should_Refuse_FetchAndWork_InsideMachineWorkRun',
      code: `${WORK_PRELUDE}export const polling = Machine.work(Polling, {
  run: () => Effect.tryPromise(() => fetch('/read')),
  answer: Served,
  within: () => 1000,
  on: {},
})`,
      errors: [work('Effect.tryPromise'), work('fetch')],
    },
    {
      name: 'Should_Refuse_Fetch_InsideAServiceMethodOutsideItsLayer',
      code: `import { Machine } from '@systemfsoftware/effect-machine'
import { Effect } from 'effect'
class Source extends Machine.Service<Source, {
  readonly load: () => Effect.Effect<Response>
}>()('shop/Source') {
  load() {
    return fetch('/x')
  }
}`,
      errors: [work('fetch')],
    },
    {
      name: 'Should_Refuse_Fetch_InsideALayerOfSomethingOtherThanAMachineService',
      code: `${IMPORTS}${SOURCE}const fake = { layer: <T>(live: T) => live }
export const live = fake.layer({ read: () => fetch('/x') })`,
      errors: [work('fetch')],
    },
    {
      name: 'Should_Refuse_AMachineStartedByHand',
      code: `import { Machine } from '@systemfsoftware/effect-machine'
import { Effect } from 'effect'
export const program = (machine: unknown) => Effect.runPromise(Machine.run(machine, { input: undefined }))`,
      errors: [run('Effect.runPromise')],
    },
    {
      name: 'Should_Refuse_AnAliasedRunner',
      code: `import * as Fx from 'effect/Effect'
const start = Fx.runFork
start(program)`,
      errors: [run('Effect.runFork')],
    },
    {
      name: 'Should_Refuse_ARunnerImportedByName',
      code: `import { runPromise } from 'effect/Effect'
await runPromise(program)`,
      errors: [run('Effect.runPromise')],
    },
    {
      name: 'Should_Refuse_AWaitImportedByName',
      code: `${IMPORTS}${SOURCE}import { sleep } from 'effect/Effect'
export const pause = sleep(5000)`,
      errors: [work('Effect.sleep')],
    },
    {
      name: 'Should_Refuse_APollBuiltFromAStream',
      code: `${IMPORTS}${SOURCE}export const checks = Stream.tick('5 seconds')`,
      errors: [work('Stream.tick')],
    },
    {
      name: 'Should_Refuse_ARunner_EvenInsideAMachineServiceLayer',
      code: `import { Machine } from '@systemfsoftware/effect-machine'
import { Effect } from 'effect'
class Source extends Machine.Service<Source, {
  readonly run: () => Effect.Effect<void>
}>()('shop/Source') {}
export const live = Source.layer({
  run: () => Effect.runPromise(Effect.void),
})`,
      errors: [run('Effect.runPromise')],
    },
  ],
})

ruleTester.run('decision-answer-is-used', decisionAnswerIsUsed, {
  valid: [
    {
      name: 'Should_Accept_ADecision_WhoseAnswerIsReturned',
      code: `${IMPORTS}export const judge = (order: string) => settle.decide({ order })`,
    },
    {
      name: 'Should_Accept_AMachineRun_ThatIsReturned',
      code: `${IMPORTS}export const program = (input: unknown) => Machine.run(machine, {
  input, signals: Stream.empty, layer: Layer.empty,
})`,
    },
    {
      name: 'Should_NotSee_AnAnswerThatIsReadAndNotObeyed',
      code: `${IMPORTS}export const program = Effect.gen(function* () {
  yield* Effect.log(settle.decide({ order: 'order-7' }))
  yield* Payments.charge('order-7')
})`,
    },
  ],
  invalid: [
    {
      name: 'Should_Refuse_a06_AMachineRunThatNothingUses',
      code: `${IMPORTS}Machine.run(machine, { input, signals: Stream.empty, layer: Layer.empty })
export const program = Payments.charge('order-7')`,
      errors: [discarded('a Machine.run that nothing runs')],
    },
    {
      name: 'Should_Refuse_AVoidedMachineRun',
      code: `${IMPORTS}void Machine.run(machine, { input, signals: Stream.empty, layer: Layer.empty })`,
      errors: [discarded('a Machine.run that nothing runs')],
    },
    {
      name: 'Should_Refuse_a07_ADecisionThatIsAskedAndIgnored',
      code: `${IMPORTS}export const program = Effect.gen(function* () {
  settle.decide({ order: 'order-7' })
  yield* Payments.charge('order-7')
})`,
      errors: [discarded('a discarded decision')],
    },
  ],
})

ruleTester.run('machine-decide-names-every-case', machineDecideNamesEveryCase, {
  valid: [
    {
      name: 'Should_Accept_HandlersThatNameEveryCase',
      code: workWithHandlers(`{
    Served: (state, served) => Match.value(served).pipe(
      Match.tag('Served', () => Waiting.make({})),
      Match.exhaustive,
    ),
    TimedOut: (state) => Waiting.make({}),
  }`),
    },
    {
      name: 'Should_Accept_WaitHandlersThatNameEveryCase',
      code: waitWithHandlers(`{
    Served: (state, signal) => Waiting.make({}),
    TimedOut: (state) => Polling.make({}),
  }`),
    },
    {
      name: 'Should_Accept_AHandlerBoundToAModuleScopeFunction',
      code: workWithHandlers(
        `{ Served: settle, TimedOut: () => Waiting.make({}) }`,
        'const settle = (state: unknown, served: unknown) => Waiting.make({})',
      ),
    },
    {
      name: 'Should_Accept_AnOnRecordBoundToAConst',
      code: workWithHandlers(
        'handlers',
        'const handlers = { Served: (state: unknown) => Waiting.make({}), TimedOut: () => Waiting.make({}) }',
      ),
    },
    {
      name: 'Should_Accept_ACommandThatNamesEveryAnswerCase',
      code: workWithHandlers(
        `{ Served: (state, fact) => Waiting.make({}), TimedOut: () => Waiting.make({}) }`,
        '',
        "(_state: unknown, answer: unknown) => Match.value(answer).pipe(Match.tag('Served', () => answer), Match.exhaustive)",
      ),
    },
    {
      name: 'Should_Accept_ACommandBoundToAModuleScopeFunction',
      code: workWithHandlers(
        `{ Served: (state, fact) => Waiting.make({}), TimedOut: () => Waiting.make({}) }`,
        'const pick = (_state: unknown, answer: unknown) => answer',
        'pick',
      ),
    },
    {
      name: 'Should_Ignore_AnOpenMatcher_OutsideTheHandlers',
      code: workWithHandlers(
        `{ Served: (state, served) => Waiting.make({}), TimedOut: () => Waiting.make({}) }`,
        'export const label = Match.type<number>().pipe(Match.orElse(() => "n"))',
      ),
    },
  ],
  invalid: [
    {
      name: 'Should_Refuse_AFallback_InAHandler',
      code: workWithHandlers(`{
    Served: (state, served) => Match.value(served).pipe(Match.tag('Served', () => Waiting.make({})), Match.orElse(() => Waiting.make({}))),
    TimedOut: () => Waiting.make({}),
  }`),
      errors: [catchAll('Match.orElse')],
    },
    {
      name: 'Should_Refuse_AFallback_InAMatcherAHandlerCalls',
      code: workWithHandlers(
        `{ Served: settle, TimedOut: () => Waiting.make({}) }`,
        "const settle = (state: unknown, fact: unknown) => Match.type<Fact>().pipe(Match.tag('Served', () => Waiting.make({})), Match.orElse(() => Waiting.make({})))",
      ),
      errors: [catchAll('Match.orElse')],
    },
    {
      name: 'Should_Refuse_ADefaultCase_InAHelperAHandlerCalls',
      code: workWithHandlers(
        `{ Served: (state, served) => settle(served), TimedOut: () => Waiting.make({}) }`,
        "function settle(fact: { _tag: string }) { switch (fact._tag) { case 'Served': return Waiting.make({}); default: return Waiting.make({}) } }",
      ),
      errors: [catchAll('a default case')],
    },
    {
      name: 'Should_Refuse_ADefaultCase_InAWaitHandler',
      code: waitWithHandlers(`{
    Served: (state, signal) => { switch (signal._tag) { case 'Served': return Waiting.make({}); default: return Polling.make({}) } },
    TimedOut: () => Polling.make({}),
  }`),
      errors: [catchAll('a default case')],
    },
    {
      name: 'Should_Refuse_AFallback_ThroughARenamedMatchImport',
      code: `import { Machine } from '@systemfsoftware/effect-machine'
import { Effect, Match as M, Schema } from 'effect'
const Polling = Schema.TaggedStruct('Polling', {})
const Waiting = Schema.TaggedStruct('Waiting', {})
const Served = Schema.TaggedStruct('Served', {})
export const polling = Machine.work(Polling, {
  run: () => Effect.succeed(Served.make({})),
  answer: Served,
  within: () => 1000,
  decide: {
    workflow: { decide: (answer: unknown) => answer },
    command: (_state: unknown, answer: unknown) => answer,
  },
  on: {
    Served: (state, served) => M.value(served).pipe(M.tag('Served', () => Waiting.make({})), M.orElse(() => Waiting.make({}))),
    TimedOut: () => Waiting.make({}),
  },
})`,
      errors: [catchAll('Match.orElse')],
    },
    {
      name: 'Should_Refuse_ADefaultCase_InAnOnRecordStoredInAConst',
      code: workWithHandlers(
        'handlers',
        "const handlers = { Served: (state: unknown, fact: { _tag: string }) => { switch (fact._tag) { case 'Served': return Waiting.make({}); default: return Waiting.make({}) } }, TimedOut: () => Waiting.make({}) }",
      ),
      errors: [catchAll('a default case')],
    },
    {
      name: 'Should_Refuse_AFallback_InTheCommand',
      code: workWithHandlers(
        `{ Served: (state, fact) => Waiting.make({}), TimedOut: () => Waiting.make({}) }`,
        '',
        "(_state: unknown, answer: unknown) => Match.value(answer).pipe(Match.tag('Served', (a) => a), Match.orElse(() => answer))",
      ),
      errors: [catchAll('Match.orElse')],
    },
    {
      name: 'Should_Refuse_AFallback_InAHelperTheCommandCalls',
      code: workWithHandlers(
        `{ Served: (state, fact) => Waiting.make({}), TimedOut: () => Waiting.make({}) }`,
        "const pick = (_state: unknown, answer: unknown) => Match.value(answer).pipe(Match.tag('Served', (a) => a), Match.orElse(() => answer))",
        'pick',
      ),
      errors: [catchAll('Match.orElse')],
    },
    {
      name: 'Should_Refuse_ADefaultCase_InTheCommand',
      code: workWithHandlers(
        `{ Served: (state, fact) => Waiting.make({}), TimedOut: () => Waiting.make({}) }`,
        '',
        "(_state: unknown, answer: { _tag: string }) => { switch (answer._tag) { case 'Served': return answer; default: return answer } }",
      ),
      errors: [catchAll('a default case')],
    },
    {
      name: 'Should_Refuse_AFallback_ThroughANamespaceMatchImport',
      code: `import { Machine } from '@systemfsoftware/effect-machine'
import * as M from 'effect/Match'
import { Effect, Schema } from 'effect'
const Polling = Schema.TaggedStruct('Polling', {})
const Waiting = Schema.TaggedStruct('Waiting', {})
const Served = Schema.TaggedStruct('Served', {})
export const polling = Machine.work(Polling, {
  run: () => Effect.succeed(Served.make({})),
  answer: Served,
  within: () => 1000,
  decide: {
    workflow: { decide: (answer: unknown) => answer },
    command: (_state: unknown, answer: unknown) => answer,
  },
  on: {
    Served: (state: unknown, served: unknown) =>
      M.value(served).pipe(M.tag('Served', () => Waiting.make({})), M.orElse(() => Waiting.make({}))),
    TimedOut: () => Waiting.make({}),
  },
})`,
      errors: [catchAll('Match.orElse')],
    },
  ],
})

ruleTester.run('make-body-purity on Machine.run', makeBodyPurity, {
  valid: [
    {
      name: 'Should_Ignore_TheNewMachineRunShape',
      code: `import { Machine } from '@systemfsoftware/effect-machine'
export const program = (machine: unknown, input: unknown) => Machine.run(machine, { input })`,
    },
  ],
  invalid: [],
})

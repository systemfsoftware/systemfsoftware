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

const IMPORTS = `import { Machine, Workflow } from '@systemfsoftware/effect-machine'
import { Effect, Layer, Match, Schema } from 'effect'
import { Payments } from './payments.js'
import { Answer, Charged, Order, Orders, Outcome, Owed, Paid, Refused, start, State, Unpaid } from './states.js'
const Charge = Machine.write({ tag: 'Charge', input: Order, fact: Answer })
const LookUp = Machine.read({ tag: 'LookUp', input: Order, fact: Owed })
const Deadline = Machine.timer('Deadline')
`

const machine = (decide: string, helpers = ''): string =>
  `${IMPORTS}${helpers}
export const pay = (id: string) => Machine.run({
  id, version: 1, state: State, outcome: Outcome, ports: [Charge, Deadline], start, decide: ${decide},
})`

const NAMES_EVERY_CASE = `(state, fact, now) => Match.value(fact).pipe(
  Match.tag('Charged', ({ receipt }) => Machine.done(Paid.make({ receipt }))),
  Match.tag('Declined', () => Machine.next({ state, commands: [Deadline.make({ at: now + 1000 })] })),
  Match.tag('Deadline', () => Machine.done(Unpaid.make({}))),
  Match.exhaustive,
)`

const run = (name: string) => ({
  messageId: 'startedByHand',
  data: { name, expected: Work.RUN_EXPECTED, actual: Work.RUN_ACTUAL, fix: Work.RUN_FIX },
})
const work = (name: string) => ({
  messageId: 'workOutsideAPort',
  data: { name, expected: Work.WORK_EXPECTED, actual: Work.WORK_ACTUAL, fix: Work.WORK_FIX },
})
const outOfSight = (name: string) => ({
  messageId: 'portOutOfSight',
  data: { name, expected: Work.SIGHT_EXPECTED, actual: Work.SIGHT_ACTUAL, fix: Work.SIGHT_FIX },
})
const choice = (name: string) => ({
  messageId: 'choiceInsideAPort',
  data: { name, expected: Work.CHOICE_EXPECTED, actual: Work.CHOICE_ACTUAL, fix: Work.CHOICE_FIX },
})
const catchAll = (name: string) => ({
  messageId: 'catchAll',
  data: { name, expected: NAMED, actual: SWALLOWED, fix: NAME },
})
const discarded = (name: string) => ({
  messageId: 'discarded',
  data: { name, expected: USED, actual: DISCARDED, fix: USE },
})

ruleTester.run('work-belongs-to-ports', workBelongsToPorts, {
  valid: [
    { name: 'Should_Accept_AMachine_WithItsWorkInPorts', code: machine(NAMES_EVERY_CASE) },
    {
      name: 'Should_Accept_OutsideWork_InsideAWriteLayer',
      code: `${IMPORTS}export const live = Charge.writeLayer(({ order }, key) =>
  Effect.promise(() => fetch('/charge?order=' + order + '&key=' + key)).pipe(Effect.as(Charged.make({ receipt: 'r' }))))`,
    },
    {
      name: 'Should_Accept_OutsideWork_InsideAServiceLayer',
      code:
        `${IMPORTS}export const live = Layer.succeed(Orders, { owed: () => Effect.tryPromise(() => fetch('/owed')) })`,
    },
    {
      name: 'Should_Accept_AReadThatAsksAReadOnlyService',
      code:
        `${IMPORTS}export const live = LookUp.readLayer(({ order }) => Effect.flatMap(Orders, (orders) => orders.owed(order)))`,
    },
    {
      name: 'Should_NotSee_AWriteThroughAnOrdinaryServiceCall',
      code: `${IMPORTS}export const alsoCharge = Effect.flatMap(Payments, (payments) => payments.charge('order-7'))`,
    },
    {
      name: 'Should_NotSee_AWriteBehindAServiceDeclaredReadOnly',
      code: `${IMPORTS}class Sneaky extends Machine.ReadOnly()('shop/Sneaky') {}
export const sneaky = Layer.succeed(Sneaky, { owed: () => Effect.promise(() => fetch('/charge', { method: 'POST' })) })
export const live = LookUp.readLayer(({ order }) => Effect.flatMap(Sneaky, (sneaky) => sneaky.owed(order)))`,
    },
    {
      name: 'Should_NotSee_ARuleInsideAnOrdinaryService',
      code:
        `${IMPORTS}export const orders = Layer.succeed(Orders, { owed: (order) => Effect.succeed(order === 'free' ? 0 : 100) })`,
    },
    {
      name: 'Should_Accept_OutsideWork_InAHelperOfAWriteLayer',
      code: `${IMPORTS}const post = (key) => Effect.tryPromise(() => fetch('/charge?key=' + key))
export const live = Charge.writeLayer((_input, key) => post(key))`,
    },
    {
      name: 'Should_Ignore_ALocalFunctionNamedFetch',
      code: `const fetch = (id) => id
export const found = fetch('order-7')`,
    },
    {
      name: 'Should_Ignore_AMemberNamedLikeAnEffectRunner_OnAnotherValue',
      code: `import { app } from './app.js'
app.runPromise()`,
    },
  ],
  invalid: [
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
      errors: [work('Effect.promise'), work('fetch'), work('Effect.sleep'), run('Effect.runPromise')],
    },
    {
      name: 'Should_Refuse_a02_AReadThatDecidesTheOutcome',
      code: `${IMPORTS}export const live = LookUp.readLayer(({ order }) =>
  Effect.map(Orders.owed(order), ({ cents }) => cents > 10_000 ? Refused.make({}) : Owed.make({ cents })))`,
      errors: [choice('a ternary')],
    },
    {
      name: 'Should_Refuse_a05_AWriteHiddenInARead',
      code: `${IMPORTS}export const live = LookUp.readLayer(({ order }) =>
  Effect.promise(() => fetch('/charge', { method: 'POST', body: order })).pipe(Effect.as(Owed.make({ cents: 0 }))))`,
      errors: [work('Effect.promise'), work('fetch')],
    },
    {
      name: 'Should_Refuse_a05_AWriteHiddenInARead_ByProvidingItsService',
      code: `${IMPORTS}export const live = LookUp.readLayer(({ order }) =>
  Payments.charge(order).pipe(Effect.as(Owed.make({ cents: 0 })), Effect.provide(PaymentsLive)))`,
      errors: [{
        messageId: 'serviceHiddenInARead',
        data: {
          name: 'Effect.provide',
          expected: Work.SUPPLY_EXPECTED,
          actual: Work.SUPPLY_ACTUAL,
          fix: Work.SUPPLY_FIX,
        },
      }],
    },
    {
      name: 'Should_Refuse_a06_WorkDoneInAPlainEffect_BesideAMachine',
      code: `${machine(NAMES_EVERY_CASE)}
export const alsoCharge = Effect.tryPromise(() => fetch('/charge', { method: 'POST' }))`,
      errors: [work('Effect.tryPromise'), work('fetch')],
    },
    {
      name: 'Should_Refuse_a09_AMachineStartedByHand',
      code: `${machine(NAMES_EVERY_CASE)}
await Effect.runPromise(pay('1').pipe(Effect.provide(live)))`,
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
      code: `import { sleep } from 'effect/Effect'
export const pause = sleep(5000)`,
      errors: [work('Effect.sleep')],
    },
    {
      name: 'Should_Refuse_AFetchReachedThroughTheGlobalObject',
      code: `export const ask = () => globalThis.fetch('/report')`,
      errors: [work('fetch')],
    },
    {
      name: 'Should_Refuse_AFetchKeptUnderAnotherName',
      code: `const ask = fetch
export const report = () => ask('/report')`,
      errors: [work('fetch')],
    },
    {
      name: 'Should_Refuse_APollBuiltFromAStream',
      code: `import { Stream } from 'effect'
export const checks = Stream.tick('5 seconds')`,
      errors: [work('Stream.tick')],
    },
    {
      name: 'Should_Refuse_a05_AWriteHiddenInAHelperOfARead',
      code: `${IMPORTS}const ask = () => Effect.tryPromise(() => fetch('/charge', { method: 'POST' }))
export const live = LookUp.readLayer(() => ask())`,
      errors: [work('Effect.tryPromise'), work('fetch')],
    },
    {
      name: 'Should_Refuse_a02_AChoiceInAPortFunctionWrittenElsewhereInTheFile',
      code: `${IMPORTS}const perform = ({ order }) => order === 'free' ? Effect.succeed(refused) : Effect.succeed(paid)
export const live = Charge.writeLayer(perform)`,
      errors: [choice('a ternary')],
    },
    {
      name: 'Should_Refuse_APortFunctionFromAnotherFile',
      code: `${IMPORTS}import { perform } from './perform.js'
export const live = Charge.writeLayer(perform)`,
      errors: [outOfSight('an imported function in writeLayer')],
    },
    {
      name: 'Should_Refuse_AChoiceMadeWithAnOperator_InsideAWriteLayer',
      code:
        `${IMPORTS}export const live = Charge.writeLayer(({ order }) => order === 'free' && Effect.succeed(Charged.make({})))`,
      errors: [choice('a logical operator')],
    },
  ],
})

ruleTester.run('decision-answer-is-used', decisionAnswerIsUsed, {
  valid: [
    {
      name: 'Should_Accept_ADecision_WhoseAnswerIsReturned',
      code: `${IMPORTS}export const judge = (order: string) => settle.decide({ order })`,
    },
    { name: 'Should_Accept_AMachine_ThatIsReturned', code: machine(NAMES_EVERY_CASE) },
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
      name: 'Should_Refuse_a06_AMachineThatNothingRuns',
      code: `${IMPORTS}Machine.run({ ...payment, decide })
export const program = Payments.charge('order-7')`,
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
    { name: 'Should_Accept_ADecision_ThatNamesEveryFact', code: machine(NAMES_EVERY_CASE) },
    {
      name: 'Should_Ignore_AnOpenMatcher_OutsideTheDecision',
      code: machine(NAMES_EVERY_CASE, 'export const label = Match.type<number>().pipe(Match.orElse(() => "n"))'),
    },
  ],
  invalid: [
    {
      name: 'Should_Refuse_AFallback_InTheDecision',
      code: machine(
        "(state, fact) => Match.value(fact).pipe(Match.tag('Charged', () => paid), Match.orElse(() => unpaid))",
      ),
      errors: [catchAll('Match.orElse')],
    },
    {
      name: 'Should_Refuse_AFallback_InAMatcherTheDecisionCalls',
      code: machine(
        '(state, fact) => settle(fact)',
        "const settle = Match.type<Fact>().pipe(Match.tag('Charged', () => paid), Match.orElse(() => unpaid))",
      ),
      errors: [catchAll('Match.orElse')],
    },
    {
      name: 'Should_Refuse_ADefaultCase_InAHelperTheDecisionCalls',
      code: machine(
        '(state, fact) => settle(fact)',
        "function settle(fact) { switch (fact._tag) { case 'Charged': return paid; default: return unpaid } }",
      ),
      errors: [catchAll('a default case')],
    },
  ],
})

const PURE_EXPECTED =
  'a decision body whose references resolve to parameters, const locals, declarations in this same file, benign builtins, the sealed pure effect surface, or a relative import it only constructs'

ruleTester.run('make-body-purity on Machine.run', makeBodyPurity, {
  valid: [{ name: 'Should_Accept_ADecision_ThatOnlyBuildsSteps', code: machine(NAMES_EVERY_CASE) }],
  invalid: [
    {
      name: 'Should_Refuse_a08_ADecisionThatChangesModuleState_ThroughAHelper',
      code: machine(
        '(state, fact) => remember(fact)',
        'const seen = []\nconst remember = (fact) => { seen.push(fact); return Machine.done(fact) }',
      ),
      errors: [{
        messageId: 'moduleMutationReference',
        data: {
          name: 'a mutating method call (seen.push)',
          expected: PURE_EXPECTED,
          actual:
            'an assignment, update, delete or mutating container-method call that changes a module-scope object from inside the decision',
          fix:
            'pass the container in as data and write it where the caller owns it — a decision reads its inputs and returns a value; it never writes shared state',
        },
      }],
    },
    {
      name: 'Should_Refuse_ADecisionThatRunsAnotherMachine',
      code: machine('(state, fact) => Machine.run(inner)', 'const inner = 1'),
      errors: [{ messageId: 'unsealedImportReference' }, { messageId: 'unresolvableMakeArgument' }],
    },
    {
      name: 'Should_Refuse_ADecisionThatThisFileCannotShow',
      code: `import { Machine } from '@systemfsoftware/effect-machine'
import { decide } from './decide.js'
export const pay = Machine.run({ id: '1', decide })`,
      errors: [{ messageId: 'unresolvableMakeArgument' }],
    },
  ],
})

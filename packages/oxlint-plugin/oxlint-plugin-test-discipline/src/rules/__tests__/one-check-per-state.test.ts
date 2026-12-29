import { oneCheckPerState } from '../one-check-per-state.js'
import { createRuleTester } from './_tester.js'

const ruleTester = createRuleTester()

const FILE = '/repo/pkg/tests/one-state.test.ts'

const SECOND = {
  name: 'a second check on the same state',
  expected: 'one check per state — a non-check yield opens a new state, or assert the whole state once',
} as const

const secondError = (actual: string, fix: string) => ({
  messageId: 'secondCheck' as const,
  data: { ...SECOND, actual, fix },
})

const LOOP = {
  name: 'a check inside a loop or a forEach/map callback on one state',
  expected: 'one check per state — assert the whole array once, and for several inputs use it.each(rows)',
} as const

const loopError = (subject: string, where: string, collection: string) => ({
  messageId: 'loopCheck' as const,
  data: {
    ...LOOP,
    actual: `expect(${subject}) inside ${where}`,
    fix:
      `assert the whole array once: expect(${collection}).toEqual([...]); for several inputs: it.each(rows)(name, function* (row, { expect }) { ... })`,
  },
})

ruleTester.run('one-check-per-state', oneCheckPerState, {
  valid: [
    {
      name: 'Should_Allow_OneCheck_When_ATestChecksOnce',
      filename: FILE,
      code: `import { it } from '@systemfsoftware/vitest'
it('x', function* ({ expect }) {
  yield* expect(order).toEqual({ id: 1 })
})`,
    },
    {
      name: 'Should_Allow_ASecondCheck_When_ANonCheckEffectIsYieldedBetween',
      filename: FILE,
      code: `import { Effect } from 'effect'
import { it } from '@systemfsoftware/vitest'
it('x', function* ({ expect }) {
  yield* expect(order.id).toEqual(1)
  yield* Effect.sync(() => undefined)
  yield* expect(order.status).toEqual('Pending')
})`,
    },
    {
      name: 'Should_Allow_ASecondCheck_When_TestClockIsYieldedBetween',
      filename: FILE,
      code: `import { TestClock } from 'effect/testing'
import { it } from '@systemfsoftware/vitest'
it('x', function* ({ expect }) {
  yield* expect(order.id).toEqual(1)
  yield* TestClock.adjust('3 seconds')
  yield* expect(order.status).toEqual('Pending')
})`,
    },
    {
      name: 'Should_Allow_ASecondCheck_When_AnEffectIdentifierIsYieldedBetween',
      filename: FILE,
      code: `import { it } from '@systemfsoftware/vitest'
it('x', function* ({ expect }) {
  yield* expect(order.id).toEqual(1)
  yield* program
  yield* expect(order.status).toEqual('Pending')
})`,
    },
    {
      name: 'Should_Allow_ASecondCheck_When_StepSeparatesStates',
      filename: FILE,
      code: `import { it } from '@systemfsoftware/vitest'
import { step } from '@systemfsoftware/vitest/integration'
it('x', function* ({ expect }) {
  yield* expect(order.id).toEqual(1)
  yield* step(program)
  yield* expect(order.status).toEqual('Pending')
})`,
    },
    {
      name: 'Should_Allow_OneCheckPerBranch_When_BothBranchesCheckTheSameState',
      filename: FILE,
      code: `import { it } from '@systemfsoftware/vitest'
it('x', function* ({ expect }) {
  if (ready) {
    yield* expect(total).toEqual(1)
  } else {
    yield* expect(total).toEqual(2)
  }
})`,
    },
    {
      name: 'Should_Allow_ACheckInALoop_When_ANonCheckEffectIsYieldedBeforeEachCheck',
      filename: FILE,
      code: `import { Effect } from 'effect'
import { it } from '@systemfsoftware/vitest'
it('x', function* ({ expect }) {
  for (const item of items) {
    yield* Effect.sync(() => item)
    yield* expect(item).toEqual(1)
  }
})`,
    },
    {
      name: 'Should_Allow_ACheckInALoop_When_ANonCheckEffectIsYieldedAfterEachCheck',
      filename: FILE,
      code: `import { Effect } from 'effect'
import { it } from '@systemfsoftware/vitest'
it('x', function* ({ expect }) {
  for (const item of items) {
    yield* expect(item).toEqual(1)
    yield* Effect.sync(() => item)
  }
})`,
    },
    {
      name: 'Should_Allow_Checks_When_TheTestIsImportedFromVitest',
      filename: FILE,
      code: `import { it } from 'vitest'
it('x', function* ({ expect }) {
  yield* expect(a).toEqual(1)
  yield* expect(b).toEqual(2)
})`,
    },
    {
      name: 'Should_Allow_Checks_When_TheTestIsImportedFromEffectVitest',
      filename: FILE,
      code: `import { it } from '@effect/vitest'
it('x', function* ({ expect }) {
  yield* expect(a).toEqual(1)
  yield* expect(b).toEqual(2)
})`,
    },
    {
      name: 'Should_Allow_Checks_When_ItIsDeclaredLocally',
      filename: FILE,
      code: `const it = (name, body) => undefined
it('x', function* ({ expect }) {
  yield* expect(a).toEqual(1)
  yield* expect(b).toEqual(2)
})`,
    },
    {
      name: 'Should_Allow_OneCheckPerRow_When_EachRowChecksOnce',
      filename: FILE,
      code: `import { it } from '@systemfsoftware/vitest'
it.each(rows)('Should_CheckRow_$id', function* (row, { expect }) {
  yield* expect(row.id).toEqual(row.expected)
})`,
    },
    {
      name: 'Should_Allow_Checks_When_TheLaneIsRemoved',
      filename: FILE,
      code: `import { it } from '@systemfsoftware/vitest'
it.effect('x', function* ({ expect }) {
  yield* expect(a).toEqual(1)
  yield* expect(b).toEqual(2)
})`,
    },
    {
      name: 'Should_Allow_Checks_When_TheLaneIsScoped',
      filename: FILE,
      code: `import { it } from '@systemfsoftware/vitest'
it.scoped('x', function* ({ expect }) {
  yield* expect(a).toEqual(1)
  yield* expect(b).toEqual(2)
})`,
    },
    {
      name: 'Should_Allow_Checks_When_TheLaneIsScopedLive',
      filename: FILE,
      code: `import { it } from '@systemfsoftware/vitest'
it.scopedLive('x', function* ({ expect }) {
  yield* expect(a).toEqual(1)
  yield* expect(b).toEqual(2)
})`,
    },
    {
      name: 'Should_Allow_Checks_When_TheCallIsAProperty',
      filename: FILE,
      code: `import { it } from '@systemfsoftware/vitest'
it.prop('p', { of: [], subject: (value) => value, runs: 1 }, function* ({ expect }) {
  yield* expect(a).toEqual(1)
  yield* expect(b).toEqual(2)
})`,
    },
  ],
  invalid: [
    {
      name: 'Should_Report_SecondCheck_When_TwoMemberChecksObserveOneState',
      filename: FILE,
      code: `import { it } from '@systemfsoftware/vitest'
it('Should_CheckTheOrder', function* ({ expect }) {
  yield* expect(order.id).toEqual(1)
  yield* expect(order.status).toEqual('Pending')
})`,
      errors: [secondError(
        'a second check expect(order.status) after expect(order.id) with no non-check yield between them',
        "expect({ id: order.id, status: order.status }).toEqual({ id: 1, status: 'Pending' })",
      )],
    },
    {
      name: 'Should_Report_SecondCheck_When_TwoBareIdentifiersObserveOneState',
      filename: FILE,
      code: `import { it } from '@systemfsoftware/vitest'
it('x', function* ({ expect }) {
  yield* expect(total).toEqual(10)
  yield* expect(status).toEqual('Pending')
})`,
      errors: [secondError(
        'a second check expect(status) after expect(total) with no non-check yield between them',
        "expect({ total, status }).toEqual({ total: 10, status: 'Pending' })",
      )],
    },
    {
      name: 'Should_Report_SecondCheck_When_APlainStatementAndCallStandBetweenTheChecks',
      filename: FILE,
      code: `import { it } from '@systemfsoftware/vitest'
it('x', function* ({ expect }) {
  yield* expect(1).toEqual(1)
  const observed = 2
  compute(observed)
  yield* expect(observed).toEqual(2)
})`,
      errors: [secondError(
        'a second check expect(observed) after expect(1) with no non-check yield between them',
        'expect({ subject1: 1, observed }).toEqual({ subject1: 1, observed: 2 })',
      )],
    },
    {
      name: 'Should_Report_SecondCheck_When_TheChecksAreVariableInitializers',
      filename: FILE,
      code: `import { it } from '@systemfsoftware/vitest'
it('x', function* ({ expect }) {
  const first = yield* expect(total).toEqual(10)
  const second = yield* expect(status).toEqual('Pending')
})`,
      errors: [secondError(
        'a second check expect(status) after expect(total) with no non-check yield between them',
        "expect({ total, status }).toEqual({ total: 10, status: 'Pending' })",
      )],
    },
    {
      name: 'Should_Report_SecondCheck_When_TheSecondMatcherIsNotEquality',
      filename: FILE,
      code: `import { it } from '@systemfsoftware/vitest'
it('x', function* ({ expect }) {
  yield* expect(total).toEqual(10)
  yield* expect(status).toContain('Pend')
})`,
      errors: [secondError(
        'a second check expect(status) after expect(total) with no non-check yield between them',
        'expect({ total, status }).toEqual({ total: 10, status: ... })',
      )],
    },
    {
      name: 'Should_Report_LoopCheck_When_ACheckIsInsideAForOfLoop',
      filename: FILE,
      code: `import { it } from '@systemfsoftware/vitest'
it('x', function* ({ expect }) {
  for (const item of items) {
    yield* expect(item).toEqual(1)
  }
})`,
      errors: [loopError('item', 'a loop over items', 'items')],
    },
    {
      name: 'Should_Report_LoopCheck_When_ACheckIsInsideAForLengthLoop',
      filename: FILE,
      code: `import { it } from '@systemfsoftware/vitest'
it('x', function* ({ expect }) {
  for (let index = 0; index < items.length; index += 1) {
    yield* expect(items[index]).toEqual(1)
  }
})`,
      errors: [loopError('items[index]', 'a loop over items', 'items')],
    },
    {
      name: 'Should_Report_LoopCheck_When_ACheckIsInsideAWhileLoop',
      filename: FILE,
      code: `import { it } from '@systemfsoftware/vitest'
it('x', function* ({ expect }) {
  while (pending) {
    yield* expect(pending).toEqual(false)
  }
})`,
      errors: [loopError('pending', 'a loop over the array', 'array')],
    },
    {
      name: 'Should_Report_LoopCheck_When_ACheckIsInsideADoWhileLoop',
      filename: FILE,
      code: `import { it } from '@systemfsoftware/vitest'
it('x', function* ({ expect }) {
  do {
    yield* expect(pending).toEqual(false)
  } while (pending)
})`,
      errors: [loopError('pending', 'a loop over the array', 'array')],
    },
    {
      name: 'Should_Report_LoopCheck_When_ACheckIsInsideAForEachCallback',
      filename: FILE,
      code: `import { it } from '@systemfsoftware/vitest'
it('x', function* ({ expect }) {
  items.forEach((item) => {
    expect(item).toEqual(1)
  })
})`,
      errors: [loopError('item', 'a forEach callback over items', 'items')],
    },
    {
      name: 'Should_Report_LoopCheck_When_ACheckIsInsideAnEffectForEachCallback',
      filename: FILE,
      code: `import { Effect } from 'effect'
import { it } from '@systemfsoftware/vitest'
it('x', function* ({ expect }) {
  yield* Effect.forEach(items, (item) => expect(item).toEqual(1))
})`,
      errors: [loopError('item', 'a forEach callback over items', 'items')],
    },
    {
      name: 'Should_Report_LoopCheck_When_ACheckIsInsideAMapCallback',
      filename: FILE,
      code: `import { Effect } from 'effect'
import { it } from '@systemfsoftware/vitest'
it('x', function* ({ expect }) {
  yield* Effect.all(items.map((item) => expect(item).toEqual(1)))
})`,
      errors: [loopError('item', 'a map callback over items', 'items')],
    },
    {
      name: 'Should_Report_LoopCheck_When_ACheckIsInsideALoopAfterAnEarlierCheck',
      filename: FILE,
      code: `import { it } from '@systemfsoftware/vitest'
it('x', function* ({ expect }) {
  yield* expect(total).toEqual(10)
  for (const item of items) {
    yield* expect(item).toEqual(1)
  }
})`,
      errors: [loopError('item', 'a loop over items', 'items')],
    },
    {
      name: 'Should_Report_SecondCheck_When_AnEachRowChecksTwice',
      filename: FILE,
      code: `import { it } from '@systemfsoftware/vitest'
it.each(rows)('Should_CheckRow_$id', function* (row, { expect }) {
  yield* expect(row.id).toEqual(1)
  yield* expect(row.quantity).toEqual(2)
})`,
      errors: [secondError(
        'a second check expect(row.quantity) after expect(row.id) with no non-check yield between them',
        'expect({ id: row.id, quantity: row.quantity }).toEqual({ id: 1, quantity: 2 })',
      )],
    },
    {
      name: 'Should_Report_SecondCheck_When_TheTestIsInsideADescribeBlock',
      filename: FILE,
      code: `import { describe } from '@systemfsoftware/vitest'
describe('suite', (it) => {
  it('x', function* ({ expect }) {
    yield* expect(first).toEqual(1)
    yield* expect(second).toEqual(2)
  })
})`,
      errors: [secondError(
        'a second check expect(second) after expect(first) with no non-check yield between them',
        'expect({ first, second }).toEqual({ first: 1, second: 2 })',
      )],
    },
    {
      name: 'Should_Report_SecondCheck_When_TheTestIsInsideALayerBlock',
      filename: FILE,
      code: `import { layer } from '@systemfsoftware/vitest'
layer(Service)((it) => {
  it('x', function* ({ expect }) {
    yield* expect(first).toEqual(1)
    yield* expect(second).toEqual(2)
  })
})`,
      errors: [secondError(
        'a second check expect(second) after expect(first) with no non-check yield between them',
        'expect({ first, second }).toEqual({ first: 1, second: 2 })',
      )],
    },
    {
      name: 'Should_Report_SecondCheck_When_TheRunnerIsAnAliasedImport',
      filename: FILE,
      code: `import { test as runner } from '@systemfsoftware/vitest'
runner('x', function* ({ expect }) {
  yield* expect(first).toEqual(1)
  yield* expect(second).toEqual(2)
})`,
      errors: [secondError(
        'a second check expect(second) after expect(first) with no non-check yield between them',
        'expect({ first, second }).toEqual({ first: 1, second: 2 })',
      )],
    },
    {
      name: 'Should_Report_SecondCheck_When_TheRunnerIsANamespaceMember',
      filename: FILE,
      code: `import * as fork from '@systemfsoftware/vitest'
fork.it('x', function* ({ expect }) {
  yield* expect(first).toEqual(1)
  yield* expect(second).toEqual(2)
})`,
      errors: [secondError(
        'a second check expect(second) after expect(first) with no non-check yield between them',
        'expect({ first, second }).toEqual({ first: 1, second: 2 })',
      )],
    },
    {
      name: 'Should_Report_SecondCheck_When_TheRunnerIsAConstAlias',
      filename: FILE,
      code: `import { it } from '@systemfsoftware/vitest'
const runner = it
runner('x', function* ({ expect }) {
  yield* expect(first).toEqual(1)
  yield* expect(second).toEqual(2)
})`,
      errors: [secondError(
        'a second check expect(second) after expect(first) with no non-check yield between them',
        'expect({ first, second }).toEqual({ first: 1, second: 2 })',
      )],
    },
    {
      name: 'Should_Report_SecondCheck_When_TheRunnerIsDestructuredFromADynamicImport',
      filename: FILE,
      code: `const { it } = await import('@systemfsoftware/vitest')
it('x', function* ({ expect }) {
  yield* expect(first).toEqual(1)
  yield* expect(second).toEqual(2)
})`,
      errors: [secondError(
        'a second check expect(second) after expect(first) with no non-check yield between them',
        'expect({ first, second }).toEqual({ first: 1, second: 2 })',
      )],
    },
    {
      name: 'Should_Report_SecondCheck_When_TheRerunBodyChecksTwice',
      filename: FILE,
      code: `import { it } from '@systemfsoftware/vitest'
it('x', function* ({ expect }) {
  yield* expect(first).toEqual(1)
}, {
  rerun: function* ({ expect }) {
    yield* expect(first).toEqual(1)
    yield* expect(second).toEqual(2)
  },
})`,
      errors: [secondError(
        'a second check expect(second) after expect(first) with no non-check yield between them',
        'expect({ first, second }).toEqual({ first: 1, second: 2 })',
      )],
    },
    {
      name: 'Should_Report_SecondCheck_When_TheBodyIsPassedDataLast',
      filename: FILE,
      code: `import { it } from '@systemfsoftware/vitest'
it(function* ({ expect }) {
  yield* expect(first).toEqual(1)
  yield* expect(second).toEqual(2)
})('x')`,
      errors: [secondError(
        'a second check expect(second) after expect(first) with no non-check yield between them',
        'expect({ first, second }).toEqual({ first: 1, second: 2 })',
      )],
    },
    {
      name: 'Should_Report_SecondCheck_When_TheLiveLaneChecksTwice',
      filename: FILE,
      code: `import { it } from '@systemfsoftware/vitest'
it.live('x', function* ({ expect }) {
  yield* expect(first).toEqual(1)
  yield* expect(second).toEqual(2)
})`,
      errors: [secondError(
        'a second check expect(second) after expect(first) with no non-check yield between them',
        'expect({ first, second }).toEqual({ first: 1, second: 2 })',
      )],
    },
    {
      name: 'Should_Report_SecondCheck_When_TwoMemberSubjectsShareAPropertyName',
      filename: FILE,
      code: `import { it } from '@systemfsoftware/vitest'
it('x', function* ({ expect }) {
  yield* expect(order.id).toEqual(1)
  yield* expect(other.id).toEqual(2)
})`,
      errors: [secondError(
        'a second check expect(other.id) after expect(order.id) with no non-check yield between them',
        'expect({ id: order.id, subject2: other.id }).toEqual({ id: 1, subject2: 2 })',
      )],
    },
    {
      name: 'Should_Report_SecondCheck_When_TheFirstMatcherIsNotEquality',
      filename: FILE,
      code: `import { it } from '@systemfsoftware/vitest'
it('x', function* ({ expect }) {
  yield* expect(status).toContain('Pend')
  yield* expect(total).toEqual(10)
})`,
      errors: [secondError(
        'a second check expect(total) after expect(status) with no non-check yield between them',
        'expect({ status, total }).toEqual({ status: ..., total: 10 })',
      )],
    },
  ],
})

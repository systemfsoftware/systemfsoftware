import { oneCheckPerState } from '../one-check-per-state.js'
import { createRuleTester } from './_tester.js'

const ruleTester = createRuleTester()

const FILE = '/repo/pkg/tests/one-state.test.ts'

const secondError = (check: string) => ({
  messageId: 'secondCheck' as const,
  data: { check },
})

const loopError = (check: string) => ({
  messageId: 'loopCheck' as const,
  data: { check },
})

ruleTester.run('one-check-per-state', oneCheckPerState, {
  valid: [
    {
      name: 'Should_Allow_OneCheck_When_AliasedRunnerOrEachChecksOnce',
      filename: FILE,
      code: `import { it as run } from '@systemfsoftware/vitest'
run('one', function* ({ expect }) {
  yield* expect(total).toEqual(1)
})
run.each(rows)('row', function* (row, { expect }) {
  yield* expect(row.id).toEqual(row.expected)
})`,
    },
    {
      name: 'Should_Allow_SecondCheck_When_ANonCheckYieldOrStepIsBetween',
      filename: FILE,
      code: `import { Effect } from 'effect'
import { it } from '@systemfsoftware/vitest'
import { step } from '@systemfsoftware/vitest/integration'
it('effect', function* ({ expect }) {
  yield* expect(total).toEqual(10)
  yield* Effect.sync(() => undefined)
  yield* expect(status).toEqual('Pending')
})
it('step', function* ({ expect }) {
  yield* expect(total).toEqual(10)
  yield* step(program)
  yield* expect(status).toEqual('Pending')
})
it('nested', function* ({ expect }) {
  yield* expect(total).toEqual(10)
  if (ready) {
    yield* Effect.sync(() => undefined)
  }
  yield* expect(status).toEqual('Pending')
})`,
    },
    {
      name: 'Should_Allow_Checks_When_BranchesOrLoopIterationsSeparateStates',
      filename: FILE,
      code: `import { Effect } from 'effect'
import { it } from '@systemfsoftware/vitest'
it('branch', function* ({ expect }) {
  if (ready) {
    yield* expect(total).toEqual(1)
  } else {
    yield* expect(total).toEqual(2)
  }
})
it('loop reset', function* ({ expect }) {
  for (const item of items) {
    yield* Effect.sync(() => item)
    yield* expect(item).toEqual(1)
  }
})`,
    },
    {
      name: 'Should_Allow_Checks_When_TheRunnerIsNotForkVitest',
      filename: FILE,
      code: `import { it } from 'vitest'
import { test } from '@effect/vitest'
it('a', function* ({ expect }) {
  yield* expect(a).toEqual(1)
  yield* expect(b).toEqual(2)
})
test('b', function* ({ expect }) {
  yield* expect(a).toEqual(1)
  yield* expect(b).toEqual(2)
})`,
    },
    {
      name: 'Should_Allow_Checks_When_TheLaneIsPropertyOrRemoved',
      filename: FILE,
      code: `import { it } from '@systemfsoftware/vitest'
it.prop('p', { of: [], subject: (value) => value }, function* ({ expect }) {
  yield* expect(a).toEqual(1)
  yield* expect(b).toEqual(2)
})
it.effect('e', function* ({ expect }) {
  yield* expect(a).toEqual(1)
  yield* expect(b).toEqual(2)
})
it.scoped('s', function* ({ expect }) {
  yield* expect(a).toEqual(1)
  yield* expect(b).toEqual(2)
})`,
    },
    {
      name: 'Should_Allow_SecondCheck_When_TheLiveLaneYieldsAnIdentifierEffectBetween',
      filename: FILE,
      code: `import { it } from '@systemfsoftware/vitest'
it.live('live', function* ({ expect }) {
  yield* expect(total).toEqual(10)
  yield* program
  yield* expect(status).toEqual('Pending')
})`,
    },
  ],
  invalid: [
    {
      name: 'Should_Report_SecondCheck_When_PlainStatementsStandBetweenChecks',
      filename: FILE,
      code: `import { it } from '@systemfsoftware/vitest'
it('x', function* ({ expect }) {
  yield* expect(order.id).toEqual(1)
  const observed = 2
  compute(observed)
  yield* expect(order.status).toEqual('Pending')
})`,
      errors: [secondError("expect(order.status).toEqual('Pending')")],
    },
    {
      name: 'Should_Report_SecondCheck_When_AnAliasedImportChecksTwice',
      filename: FILE,
      code: `import { it as run } from '@systemfsoftware/vitest'
run('x', function* ({ expect }) {
  yield* expect(first).toEqual(1)
  yield* expect(second).toEqual(2)
})`,
      errors: [secondError('expect(second).toEqual(2)')],
    },
    {
      name: 'Should_Report_SecondCheck_When_LiveOrEachChecksTwice',
      filename: FILE,
      code: `import { it } from '@systemfsoftware/vitest'
it.live('live', function* ({ expect }) {
  yield* expect(first).toEqual(1)
  yield* expect(second).toEqual(2)
})
it.each(rows)('row', function* (row, { expect }) {
  yield* expect(row.id).toEqual(1)
  yield* expect(row.quantity).toEqual(2)
})`,
      errors: [
        secondError('expect(second).toEqual(2)'),
        secondError('expect(row.quantity).toEqual(2)'),
      ],
    },
    {
      name: 'Should_Report_SecondCheck_When_ANestedListWithoutANonCheckYieldSeparatesChecks',
      filename: FILE,
      code: `import { it } from '@systemfsoftware/vitest'
it('x', function* ({ expect }) {
  yield* expect(a).toEqual(1)
  if (flag) {
    yield* expect(b).toEqual(2)
  }
  yield* expect(c).toEqual(3)
})`,
      errors: [secondError('expect(c).toEqual(3)')],
    },
    {
      name: 'Should_Report_LoopCheck_When_LoopsCheckWithoutANonCheckYieldInTheBody',
      filename: FILE,
      code: `import { it } from '@systemfsoftware/vitest'
it('x', function* ({ expect }) {
  for (const item of items) {
    yield* expect(item).toEqual(1)
  }
  while (pending) {
    yield* expect(pending).toEqual(false)
  }
})`,
      errors: [
        loopError('expect(item).toEqual(1)'),
        loopError('expect(pending).toEqual(false)'),
      ],
    },
    {
      name: 'Should_Report_LoopCheck_When_ForEachOrMapCallbacksCheck',
      filename: FILE,
      code: `import { it } from '@systemfsoftware/vitest'
it('x', function* ({ expect }) {
  items.forEach((item) => {
    expect(item).toEqual(1)
  })
  items.map((item) => expect(item).toEqual(2))
})`,
      errors: [
        loopError('expect(item).toEqual(1)'),
        loopError('expect(item).toEqual(2)'),
      ],
    },
  ],
})

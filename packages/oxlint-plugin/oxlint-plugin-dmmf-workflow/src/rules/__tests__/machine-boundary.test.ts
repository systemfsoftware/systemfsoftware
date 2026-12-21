import { RuleTester } from 'oxlint/plugins-dev'
import * as vitest from 'vitest'

import { machineCallbackBoundary, workflowTransitivePurity } from '../machine-boundary.js'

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

const SOURCE = '/repo/packages/example/src/controller.ts'

ruleTester.run('machine-callback-boundary', machineCallbackBoundary, {
  valid: [
    {
      name: 'Should_AllowAPureReadCallback',
      filename: SOURCE,
      code: `import { Machine } from '@systemfsoftware/effect-machine'\n` +
        `export const read = Machine.read({ run: () => 1 })\n`,
    },
    {
      name: 'Should_IgnoreAnUnrelatedEffectRun',
      filename: '/repo/packages/example/src/one-shot.ts',
      code: `import { Effect } from 'effect'\nexport const value = Effect.runPromise(Effect.succeed(1))\n`,
    },
  ],
  invalid: [
    {
      name: 'Should_RejectDecodeInsideMachineRead',
      filename: SOURCE,
      code: `import { Machine } from '@systemfsoftware/effect-machine'\n` +
        `export const read = Machine.read({ run: () => { return JSON.parse('{}') } })\n`,
      errors: [{ messageId: 'fusedRead' }],
    },
    {
      name: 'Should_RejectTransitionConstructionInsideMachineRead',
      filename: SOURCE,
      code: `import { Machine, Transition } from '@systemfsoftware/effect-machine'\n` +
        `export const read = Machine.read({ run: () => { return Transition.to('Idle', {}) } })\n`,
      errors: [{ messageId: 'fusedRead' }],
    },
    {
      name: 'Should_RejectDirectEffectExecutionInAControlledProgram',
      filename: SOURCE,
      code: `import { Machine } from '@systemfsoftware/effect-machine'\n` +
        `export const run = () => Effect.runPromise(Effect.succeed(1))\n`,
      errors: [{ messageId: 'directRun' }],
    },
  ],
})

ruleTester.run('workflow-transitive-purity', workflowTransitivePurity, {
  valid: [
    {
      name: 'Should_AllowAPureLocalHelper',
      filename: SOURCE,
      code: `import { Workflow } from '@systemfsoftware/effect-cell-types'\n` +
        `const pure = () => 1\n` +
        `export const workflow = Workflow.make({ command: {}, decision: {}, error: {}, decide: () => pure() })\n`,
    },
  ],
  invalid: [
    {
      name: 'Should_RejectAmbientIoInASameFileHelper',
      filename: SOURCE,
      code: `import { Workflow } from '@systemfsoftware/effect-cell-types'\n` +
        `const readClock = () => Date.now()\n` +
        `export const workflow = Workflow.make({ command: {}, decision: {}, error: {}, decide: () => readClock() })\n`,
      errors: [{ messageId: 'transitiveIo' }],
    },
  ],
})

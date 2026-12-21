import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { RuleTester } from 'oxlint/plugins-dev'
import * as vitest from 'vitest'

import { machineCallbackBoundary, vendoredRuntimeBoundary, workflowTransitivePurity } from '../machine-boundary.js'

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

const BRIDGE = '/repo/packages/effect-machine/src/internal/vendor-bridge.ts'
const SOURCE = '/repo/packages/example/src/controller.ts'

const FIXTURES = mkdtempSync(join(tmpdir(), 'machine-boundary-'))
mkdirSync(join(FIXTURES, 'src'), { recursive: true })
writeFileSync(join(FIXTURES, 'src', 'clock.ts'), 'export const now = () => Date.now()\n')
writeFileSync(join(FIXTURES, 'src', 'pure.ts'), 'export const pure = () => 1\n')
writeFileSync(
  join(FIXTURES, 'src', 'controller.ts'),
  `import { Machine } from '@systemfsoftware/effect-machine'\n` +
    `export const machine = Machine.define({ id: 'x' })\n`,
)
writeFileSync(
  join(FIXTURES, 'src', 'machine-runner.ts'),
  `import { Machine } from '@systemfsoftware/effect-machine'\n` +
    `export const run = () => Effect.runPromise(Effect.succeed(1))\n`,
)

vitest.afterAll(() => {
  rmSync(FIXTURES, { recursive: true, force: true })
})

ruleTester.run('vendored-runtime-boundary', vendoredRuntimeBoundary, {
  valid: [
    {
      name: 'Should_AllowThePrivateBridgeToImportVendoredRuntime',
      filename: BRIDGE,
      code: `import { createMachine } from 'xstate'\nexport { createMachine }\n`,
    },
    {
      name: 'Should_IgnoreAnUnrelatedImport',
      filename: SOURCE,
      code: `import { Effect } from 'effect'\nexport { Effect }\n`,
    },
  ],
  invalid: [
    {
      name: 'Should_RejectAStaticVendoredImportOutsideTheBridge',
      filename: SOURCE,
      code: `import { createMachine } from 'xstate'\nexport { createMachine }\n`,
      errors: [{ messageId: 'vendoredImport' }],
    },
    {
      name: 'Should_RejectADynamicVendoredImport',
      filename: SOURCE,
      code: `export const load = () => import('@xstate/effect')\n`,
      errors: [{ messageId: 'vendoredImport' }],
    },
    {
      name: 'Should_RejectARelativeTraversalIntoTheVendoredTree',
      filename: SOURCE,
      code: `import { x } from '../../../repos/xstate/packages/core/src/index.ts'\nexport { x }\n`,
      errors: [{ messageId: 'vendoredImport' }],
    },
    {
      name: 'Should_RejectARequireOfTheVendoredRuntime',
      filename: SOURCE,
      code: `export const load = () => require('xstate')\n`,
      errors: [{ messageId: 'vendoredImport' }],
    },
    {
      name: 'Should_RejectABridgeReExport',
      filename: BRIDGE,
      code: `export * from 'xstate'\n`,
      errors: [{ messageId: 'vendoredReExport' }],
    },
  ],
})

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
      filename: join(FIXTURES, 'src', 'machine-runner.ts'),
      code: `import { Machine } from '@systemfsoftware/effect-machine'\n` +
        `export const run = () => Effect.runPromise(Effect.succeed(1))\n`,
      errors: [{ messageId: 'directRun' }],
    },
    {
      name: 'Should_FollowAControlMachineImportIntoAnotherModule',
      filename: join(FIXTURES, 'src', 'runner.ts'),
      code: `import { machine } from './controller.js'\n` +
        `export const run = () => Effect.runPromise(Effect.succeed(1))\n`,
      errors: [{ messageId: 'directRun' }],
    },
  ],
})

ruleTester.run('workflow-transitive-purity', workflowTransitivePurity, {
  valid: [
    {
      name: 'Should_AllowAPureRelativeHelper',
      filename: join(FIXTURES, 'src', 'entry.workflow.ts'),
      code: `import { Workflow } from '@systemfsoftware/effect-cell-types'\n` +
        `import { pure } from './pure.js'\n` +
        `export const workflow = Workflow.make({ command: {}, decision: {}, error: {}, decide: () => pure() })\n`,
    },
  ],
  invalid: [
    {
      name: 'Should_RejectAmbientIoReachedThroughARelativeImport',
      filename: join(FIXTURES, 'src', 'entry.workflow.ts'),
      code: `import { Workflow } from '@systemfsoftware/effect-cell-types'\n` +
        `import { now } from './clock.js'\n` +
        `export const workflow = Workflow.make({ command: {}, decision: {}, error: {}, decide: () => now() })\n`,
      errors: [{ messageId: 'transitiveIo' }],
    },
    {
      name: 'Should_RejectAmbientIoInASameFileHelper',
      filename: join(FIXTURES, 'src', 'local-helper.workflow.ts'),
      code: `import { Workflow } from '@systemfsoftware/effect-cell-types'\n` +
        `const readClock = () => Date.now()\n` +
        `export const workflow = Workflow.make({ command: {}, decision: {}, error: {}, decide: () => readClock() })\n`,
      errors: [{ messageId: 'transitiveIo' }],
    },
  ],
})

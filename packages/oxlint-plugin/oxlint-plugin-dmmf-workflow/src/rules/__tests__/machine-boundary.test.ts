import { RuleTester } from 'oxlint/plugins-dev'
import * as vitest from 'vitest'

import { makeMachineCallbackBoundary, makeWorkflowTransitivePurity } from '../machine-boundary.js'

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
const modules = new Map<string, string>([
  ['/repo/packages/example/src/clock.ts', 'export const now = () => Date.now()\n'],
  ['/repo/packages/example/src/clock.schema.ts', 'export const now = () => Date.now()\n'],
  ['/repo/packages/example/src/pure.ts', 'export const pure = () => 1\n'],
  [
    '/repo/packages/example/src/machine.ts',
    `import { Machine } from '@systemfsoftware/effect-machine'\nexport const machine = Machine.define({})\n`,
  ],
  ['/repo/packages/example/src/controller/index.ts', `export * from '../machine.js'\n`],
  ['/repo/packages/example/src/reader.ts', `export const gather = () => JSON.parse('{}')\n`],
  [
    '/repo/packages/example/src/typed.ts',
    'export function now(callback: () => void): number { return Date.now() }\n',
  ],
  [
    '/repo/packages/example/src/dynamic.ts',
    `export const load = () => import('./machine.js')\n`,
  ],
  [
    '/repo/packages/example/src/unresolved.ts',
    'export const load = (name: string) => import(name)\n',
  ],
  [
    '/repo/packages/example/src/driver.ts',
    `import { machine } from './machine.js'\nexport const load = () => import('@acme/chain-client')\n`,
  ],
  [
    '/repo/packages/example/node_modules/@systemfsoftware/other/package.json',
    JSON.stringify({ exports: { '.': { '@systemfsoftware/source': './src/mod.ts' } } }),
  ],
  [
    '/repo/packages/example/node_modules/@systemfsoftware/other/src/mod.ts',
    `import { Machine } from '@systemfsoftware/effect-machine'\nexport const machine = Machine.define({})\n`,
  ],
])
const readModule = (filename: string): string | undefined => modules.get(filename)
const machineCallbackBoundary = makeMachineCallbackBoundary(readModule)
const workflowTransitivePurity = makeWorkflowTransitivePurity(readModule)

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
    {
      name: 'Should_AllowADriverLoadedDynamicallyInAControlledImportGraph',
      filename: SOURCE,
      code: `import { load } from './driver.js'\nexport const start = load\n`,
    },
    {
      name: 'Should_IgnoreATypeOnlyMachineImport',
      filename: SOURCE,
      code: `import type { SealedMachine } from '@systemfsoftware/effect-machine'\n` +
        `import { Effect } from 'effect'\n` +
        `export const value = Effect.runPromise(Effect.succeed(1))\n`,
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
      name: 'Should_RejectDecodeInsideANamedReadCallback',
      filename: SOURCE,
      code: `import { Machine } from '@systemfsoftware/effect-machine'\n` +
        `const gather = () => JSON.parse('{}')\n` +
        `export const read = Machine.read({ run: gather })\n`,
      errors: [{ messageId: 'fusedRead' }],
    },
    {
      name: 'Should_RejectDecodeInsideAnImportedReadCallback',
      filename: SOURCE,
      code: `import { Machine } from '@systemfsoftware/effect-machine'\n` +
        `import { gather } from './reader.js'\n` +
        `export const read = Machine.read({ run: gather })\n`,
      errors: [{ messageId: 'fusedRead' }],
    },
    {
      name: 'Should_RejectDirectEffectExecutionInAControlledProgram',
      filename: SOURCE,
      code: `import { Machine } from '@systemfsoftware/effect-machine'\n` +
        `import { Effect } from 'effect'\n` +
        `export const run = () => Effect.runPromise(Effect.succeed(1))\n`,
      errors: [{ messageId: 'directRun' }],
    },
    {
      name: 'Should_RejectANamedEffectRunnerInAControlledProgram',
      filename: SOURCE,
      code: `import { Machine } from '@systemfsoftware/effect-machine'\n` +
        `import { runPromise } from 'effect/Effect'\n` +
        `export const run = () => runPromise(Effect.succeed(1))\n`,
      errors: [{ messageId: 'directRun' }],
    },
    {
      name: 'Should_FollowAControlledMachineImportIntoAnotherModule',
      filename: '/repo/packages/example/src/runner.ts',
      code: `import { machine } from './machine.js'\n` +
        `import { Effect } from 'effect'\n` +
        `export const run = () => Effect.runPromise(Effect.succeed(1))\n`,
      errors: [{ messageId: 'directRun' }],
    },
    {
      name: 'Should_FollowAControlledMachineThroughADirectoryBarrel',
      filename: '/repo/packages/example/src/runner.ts',
      code: `import { machine } from './controller/index.js'\n` +
        `import { Effect } from 'effect'\n` +
        `export const run = () => Effect.runPromise(Effect.succeed(1))\n`,
      errors: [{ messageId: 'directRun' }],
    },
    {
      name: 'Should_FollowAControlledMachineThroughALiteralDynamicImport',
      filename: SOURCE,
      code: `import { Effect } from 'effect'\n` +
        `export const load = () => import('./machine.js')\n` +
        `export const run = () => Effect.runPromise(Effect.succeed(1))\n`,
      errors: [{ messageId: 'directRun' }],
    },
    {
      name: 'Should_FollowAControlledMachineThroughAWorkspacePackage',
      filename: SOURCE,
      code: `import { machine } from '@systemfsoftware/other'\n` +
        `import { Effect } from 'effect'\n` +
        `export const run = () => Effect.runPromise(Effect.succeed(1))\n`,
      errors: [{ messageId: 'directRun' }],
    },
    {
      name: 'Should_RejectAnUnresolvedDynamicEdgeInAControlledImportGraph',
      filename: SOURCE,
      code: `import { load } from './unresolved.js'\n` +
        `import { machine } from './machine.js'\n`,
      errors: [{ messageId: 'unresolvedImport' }],
    },
    {
      name: 'Should_NotMistakeACheckoutAncestorNamedTestForATestFile',
      filename: '/test/checkout/packages/example/src/runner.ts',
      code: `import { Machine } from '@systemfsoftware/effect-machine'\n` +
        `import { Effect } from 'effect'\n` +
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
    {
      name: 'Should_AllowAPureRelativeHelper',
      filename: '/repo/packages/example/src/entry.ts',
      code: `import { Workflow } from '@systemfsoftware/effect-cell-types'\n` +
        `import { pure } from './pure.js'\n` +
        `export const workflow = Workflow.make({ command: {}, decision: {}, error: {}, decide: () => pure() })\n`,
    },
    {
      name: 'Should_IgnoreAnUnusedLocalIoHelper',
      filename: SOURCE,
      code: `import { Workflow } from '@systemfsoftware/effect-cell-types'\n` +
        `const telemetry = () => console.log('unused')\n` +
        `export const workflow = Workflow.make({ command: {}, decision: {}, error: {}, decide: () => 1 })\n`,
    },
  ],
  invalid: [
    {
      name: 'Should_RejectAPlatformDriverImportFromADecisionModule',
      filename: SOURCE,
      code: `import { Workflow } from '@systemfsoftware/effect-cell-types'\n` +
        `import { readFileSync } from 'node:fs'\n` +
        `export const workflow = Workflow.make({ command: {}, decision: {}, error: {}, decide: () => 1 })\n`,
      errors: [{ messageId: 'decisionImport' }],
    },
    {
      name: 'Should_RejectAmbientIoReachedThroughARelativeImport',
      filename: '/repo/packages/example/src/entry.ts',
      code: `import { Workflow } from '@systemfsoftware/effect-cell-types'\n` +
        `import { now } from './clock.js'\n` +
        `export const workflow = Workflow.make({ command: {}, decision: {}, error: {}, decide: () => now() })\n`,
      errors: [{ messageId: 'transitiveIo' }],
    },
    {
      name: 'Should_RejectAmbientIoReachedThroughARelativeSchemaImport',
      filename: '/repo/packages/example/src/entry.ts',
      code: `import { Workflow } from '@systemfsoftware/effect-cell-types'\n` +
        `import { now } from './clock.schema.js'\n` +
        `export const workflow = Workflow.make({ command: {}, decision: {}, error: {}, decide: () => now() })\n`,
      errors: [{ messageId: 'transitiveIo' }],
    },
    {
      name: 'Should_RejectAmbientIoInAFunctionWithACallbackTypeAnnotation',
      filename: '/repo/packages/example/src/entry.ts',
      code: `import { Workflow } from '@systemfsoftware/effect-cell-types'\n` +
        `import { now } from './typed.js'\n` +
        `export const workflow = Workflow.make({ command: {}, decision: {}, error: {}, decide: () => now(() => 1) })\n`,
      errors: [{ messageId: 'transitiveIo' }],
    },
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

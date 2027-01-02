import { RuleTester } from 'oxlint/plugins-dev'
import * as vitest from 'vitest'

import { DISCARDED_ACTUAL, EXPECTED, FIX, UNRUN_ACTUAL } from '../machine-built-is-run.config.js'
import { machineBuiltIsRun } from '../machine-built-is-run.js'

RuleTester.it = vitest.it
RuleTester.itOnly = vitest.it.only
RuleTester.describe = vitest.describe

const ruleTester = new RuleTester({ languageOptions: { parserOptions: { lang: 'ts' } } })

const IMPORTS = `import { Machine } from '@systemfsoftware/effect-machine'
import { Layer, Stream } from 'effect'
`
const MAKE = `Machine.make({ outcomes: [], start: () => ({}), states: {} })`
const RUN_OPTIONS = `{ input, signals: Stream.empty, layer: Layer.empty }`

const unrun = {
  messageId: 'unrunMachine',
  data: {
    name: 'a machine built by Machine.make',
    expected: EXPECTED,
    actual: UNRUN_ACTUAL,
    fix: FIX,
  },
}
const discarded = {
  messageId: 'discardedMachine',
  data: {
    name: 'void machine',
    expected: EXPECTED,
    actual: DISCARDED_ACTUAL,
    fix: FIX,
  },
}

ruleTester.run('machine-built-is-run', machineBuiltIsRun, {
  valid: [
    {
      name: 'Should_Accept_AMachineThatAProgramRuns',
      code: `import { Machine, Program } from '@systemfsoftware/effect-machine'
const watch = ${MAKE}
export const watching = Program.run({ machine: watch, input })`,
    },
    {
      name: 'Should_Accept_ADirectMachineMakeInsideMachineRun',
      code: `${IMPORTS}export const program = (input: unknown) => Machine.run(${MAKE}, ${RUN_OPTIONS})`,
    },
    {
      name: 'Should_Accept_AMachineInALocalConstantReachingMachineRun',
      code: `${IMPORTS}const machine = ${MAKE}
export const program = (input: unknown) => Machine.run(machine, ${RUN_OPTIONS})`,
    },
    {
      name: 'Should_Accept_AMachineThroughAnAliasConstChain',
      code: `${IMPORTS}const built = ${MAKE}
const machine = built
export const program = (input: unknown) => Machine.run(machine, ${RUN_OPTIONS})`,
    },
    {
      name: 'Should_Accept_AMachineFromALocalArrowFunctionReturningIt',
      code: `${IMPORTS}const watching = (windows: number) => Machine.make({
  outcomes: [], start: () => ({ windows }), states: {},
})
export const collect = (input: unknown, windows: number) => Machine.run(watching(windows), ${RUN_OPTIONS})`,
    },
    {
      name: 'Should_Accept_AMachineFromALocalFunctionDeclarationReturningIt',
      code: `${IMPORTS}function watching(windows: number) {
  return Machine.make({ outcomes: [], start: () => ({ windows }), states: {} })
}
export const collect = (input: unknown, windows: number) => Machine.run(watching(windows), ${RUN_OPTIONS})`,
    },
    {
      name: 'Should_Accept_AMachineReturnedFromALocalFunctionThroughAConst',
      code: `${IMPORTS}const watching = () => {
  const made = ${MAKE}
  return made
}
export const collect = (input: unknown) => Machine.run(watching(), ${RUN_OPTIONS})`,
    },
    {
      name: 'Should_Accept_ARenamedMachineImport',
      code: `import { Machine as M } from '@systemfsoftware/effect-machine'
import { Layer, Stream } from 'effect'
export const program = (input: unknown) =>
  M.run(M.make({ outcomes: [], start: () => ({}), states: {} }), ${RUN_OPTIONS})`,
    },
    {
      name: 'Should_Accept_ANamespacePackageImport',
      code: `import * as EM from '@systemfsoftware/effect-machine'
import { Layer, Stream } from 'effect'
export const program = (input: unknown) =>
  EM.Machine.run(EM.Machine.make({ outcomes: [], start: () => ({}), states: {} }), ${RUN_OPTIONS})`,
    },
    {
      name: 'Should_Accept_DestructuredMachineMembers',
      code: `import { Machine } from '@systemfsoftware/effect-machine'
import { Layer, Stream } from 'effect'
const { make, run } = Machine
const machine = make({ outcomes: [], start: () => ({}), states: {} })
export const program = (input: unknown) => run(machine, ${RUN_OPTIONS})`,
    },
    {
      name: 'Should_Accept_AnAliasedMachineMake',
      code: `${IMPORTS}const build = Machine.make
const machine = build({ outcomes: [], start: () => ({}), states: {} })
export const program = (input: unknown) => Machine.run(machine, ${RUN_OPTIONS})`,
    },
    {
      name: 'Should_Ignore_AnUnrunMachineInsideATestFile',
      filename: '/repo/pkg/src/machine.test.ts',
      code: `${IMPORTS}export const machine = ${MAKE}`,
    },
  ],
  invalid: [
    {
      name: 'Should_Report_When_AnotherProgramMemberTakesTheMachine',
      code: `import { Machine, Program } from '@systemfsoftware/effect-machine'
const watch = ${MAKE}
export const watching = Program.make({ runs: { watch } })`,
      errors: [unrun],
    },
    {
      name: 'Should_Refuse_AnExportedMachineItsFileDoesNotRun',
      code: `${IMPORTS}export const machine = ${MAKE}`,
      errors: [unrun],
    },
    {
      name: 'Should_Refuse_AnUnexportedMachineItsFileDoesNotRun',
      code: `${IMPORTS}const machine = ${MAKE}`,
      errors: [unrun],
    },
    {
      name: 'Should_Refuse_AnExportedFactoryThatBuildsAMachineItNeverRuns',
      code: `${IMPORTS}export const watching = () => ${MAKE}`,
      errors: [unrun],
    },
    {
      name: 'Should_Refuse_AFactoryWhoseMachineIsOnlyCalledOutsideMachineRun',
      code: `${IMPORTS}const watching = () => ${MAKE}
export const program = () => watching()`,
      errors: [unrun],
    },
    {
      name: 'Should_Refuse_AMachineHandedToSomethingOtherThanMachineRun',
      code: `${IMPORTS}const helper = <T>(value: T) => value
const machine = ${MAKE}
export const program = () => helper(machine)`,
      errors: [unrun],
    },
    {
      name: 'Should_Refuse_AMachineHiddenInAnExportedContainer',
      code: `${IMPORTS}const machine = ${MAKE}
export const machines = [machine]`,
      errors: [unrun],
    },
    {
      name: 'Should_Refuse_ADefaultExportedMachine',
      code: `${IMPORTS}export default ${MAKE}`,
      errors: [unrun],
    },
    {
      name: 'Should_Refuse_VoidMachine',
      code: `${IMPORTS}const machine = ${MAKE}
void machine`,
      errors: [discarded],
    },
    {
      name: 'Should_Refuse_VoidOfADirectMachineMake',
      code: `${IMPORTS}void ${MAKE}`,
      errors: [discarded],
    },
    {
      name: 'Should_Refuse_VoidMachine_EvenWhenTheSameMachineIsRun',
      code: `${IMPORTS}const machine = ${MAKE}
export const program = (input: unknown) => Machine.run(machine, ${RUN_OPTIONS})
void machine`,
      errors: [discarded],
    },
  ],
})

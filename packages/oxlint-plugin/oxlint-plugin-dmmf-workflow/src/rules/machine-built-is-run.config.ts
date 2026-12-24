import { Schema as S } from 'effect'

const Options = S.Struct({})

export const MESSAGE = '{{name}} is forbidden. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.' as const

export const EXPECTED = 'the result of Machine.make passed to Machine.run in the same file' as const
export const UNRUN_ACTUAL = 'a machine built by Machine.make that never reaches Machine.run in this file' as const
export const DISCARDED_ACTUAL = 'a machine thrown away with void instead of passed to Machine.run' as const
export const FIX = 'export the program that calls Machine.run(machine, …) instead of the machine' as const

export const meta = {
  type: 'problem',
  docs: {
    description:
      'A machine built by Machine.make reaches Machine.run in the same file, directly, through a local constant, or through a local function that returns it. An exported machine its file does not run is forbidden, and so is void machine.',
  },
  schema: [Options],
  messages: {
    unrunMachine: MESSAGE,
    discardedMachine: MESSAGE,
  },
} as const

export const MESSAGE = '{{name}} is forbidden. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.' as const

export const EXPECTED = 'the result of Machine.make passed to Machine.run or Program.run in the same file' as const
export const UNRUN_ACTUAL =
  'a machine built by Machine.make that never reaches Machine.run or Program.run in this file' as const
export const DISCARDED_ACTUAL =
  'a machine thrown away with void instead of passed to Machine.run or Program.run' as const
export const FIX =
  'export what Machine.run(machine, …) or Program.run({ machine, … }) returns instead of the machine' as const

export const meta = {
  type: 'problem',
  docs: {
    description:
      'A machine built by Machine.make reaches Machine.run or Program.run in the same file, directly, through a local constant, or through a local function that returns it. An exported machine its file does not run is forbidden, and so is void machine.',
  },
  schema: [{ type: 'object', properties: {}, additionalProperties: true }],
  messages: {
    unrunMachine: MESSAGE,
    discardedMachine: MESSAGE,
  },
} as const

import { Schema as S } from 'effect'

const Options = S.Struct({})

const MESSAGE = '{{name}} is forbidden. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.' as const

export const EXPECTED = 'the answer of a decision or a machine used by the code that asked for it' as const
export const ACTUAL = 'an answer thrown away, so whatever follows ignores the decision' as const
export const FIX = 'act on the answer, or delete the call' as const

export const meta = {
  type: 'problem',
  docs: { description: 'The answer of a Workflow decision or a Machine.run call is not discarded.' },
  schema: [Options],
  messages: { discarded: MESSAGE },
} as const

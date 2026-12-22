import { Schema as S } from 'effect'

const Options = S.Struct({})

const MESSAGE = '{{name}} is forbidden. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.' as const

/** The members of `Match` that accept a case without naming it. */
export const CATCH_ALL_MATCHERS: ReadonlySet<string> = new Set([
  'orElse',
  'orElseAbsurd',
  'option',
  'result',
  'any',
  'defined',
  'not',
  'notUndefined',
])

export const EXPECTED = 'an arm for every case, closed by Match.exhaustive' as const
export const ACTUAL = 'a branch that swallows any case added later' as const
export const FIX =
  'name every case explicitly (Match.tag arms closed by Match.exhaustive, or one switch case per tag), so adding a case stops the build here' as const

export const meta = {
  type: 'problem',
  docs: {
    description:
      'The handlers in the on record of Machine.work and Machine.wait, the command of Machine.work decide, and the same-file code they call, name every case. A default case or an open matcher would swallow a case added later.',
  },
  schema: [Options],
  messages: { catchAll: MESSAGE },
} as const

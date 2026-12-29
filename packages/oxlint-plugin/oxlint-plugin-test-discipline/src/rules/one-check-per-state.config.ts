export const FORK_PACKAGE = '@systemfsoftware/vitest'

export const RUNNER_EXPORTS: ReadonlySet<string> = new Set(['it', 'test'])

export const BLOCK_EXPORTS: ReadonlySet<string> = new Set(['describe', 'describeWrapped', 'layer'])

export const NON_BODY_MEMBERS: ReadonlySet<string> = new Set([
  'prop',
  'law',
  'effect',
  'scoped',
  'scopedLive',
])

export const EQUALITY_MATCHERS: ReadonlySet<string> = new Set(['toEqual', 'toStrictEqual', 'toBe'])

export const MESSAGE = '{{name}} is forbidden. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.' as const

export const SECOND_CHECK_NAME = 'a second check on the same state' as const

export const SECOND_CHECK_EXPECTED =
  'one check per state — a non-check yield opens a new state, or assert the whole state once' as const

export const LOOP_CHECK_NAME = 'a check inside a loop or a forEach/map callback on one state' as const

export const LOOP_CHECK_EXPECTED =
  'one check per state — assert the whole array once, and for several inputs use it.each(rows)' as const

export const meta = {
  type: 'problem',
  docs: {
    description:
      '@systemfsoftware/vitest refuses a second check on one observed state: only a yielded Effect that is not a check makes a new state, and a loop or forEach/map callback repeats a check on the same state. The rule reports the second check and gives the combined assertion built from the subjects it found; tests from other runners are left alone, and anything the rule cannot resolve stays silent.',
  },
  schema: [],
  messages: {
    secondCheck: MESSAGE,
    loopCheck: MESSAGE,
  },
} as const

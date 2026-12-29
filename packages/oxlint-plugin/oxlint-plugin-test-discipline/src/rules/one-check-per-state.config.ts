export const SECOND_CHECK_MESSAGE =
  'second check on the same state: put both into one `expect({ ... }).toEqual({ ... })`, or yield the step that changes the state between them ({{check}})' as const

export const LOOP_CHECK_MESSAGE =
  'check inside a loop: check the whole array once, or use `it.each` ({{check}})' as const

export const meta = {
  type: 'problem',
  docs: {
    description:
      'In a test imported from @systemfsoftware/vitest, refuses a second yielded check in one statement list with no non-check yield between them, and a check inside a loop body or forEach/map callback with no non-check yield in that body.',
  },
  schema: [],
  messages: {
    secondCheck: SECOND_CHECK_MESSAGE,
    loopCheck: LOOP_CHECK_MESSAGE,
  },
} as const

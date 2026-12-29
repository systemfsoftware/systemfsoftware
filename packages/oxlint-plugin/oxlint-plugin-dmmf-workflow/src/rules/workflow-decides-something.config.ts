import { Options } from './workflow-match-exhaustive.config.js'

export const SINGLE_OUTCOME_MESSAGE =
  'Workflow.make is forbidden. Expected: a decision with two or more outcomes, or a plain function. Actual: one possible outcome: write a plain function (outcomes: {{outcomes}}). Fix: replace Workflow.make with a plain function returning {{outcomes}}.' as const

export const TWO_EMPTY_MESSAGE =
  'Workflow.make is forbidden. Expected: outcomes that carry the difference, or a boolean. Actual: two empty outcomes are a boolean: write a predicate (outcomes: {{outcomes}}). Fix: replace Workflow.make and its outcome classes with a predicate returning boolean.' as const

export const ONE_EMPTY_MESSAGE =
  'Workflow.make is forbidden. Expected: outcomes that carry data, or a typed error. Actual: something or nothing: return an Option (outcomes: {{outcomes}}). Fix: return Option.some(...) or Option.none() from a plain function instead of Workflow.make.' as const

export const meta = {
  type: 'problem',
  docs: {
    description:
      'Refuses a Workflow.make with error Never whose decision has one outcome, two empty outcomes (a boolean) or one empty outcome of two (an Option).',
  },
  schema: [Options],
  messages: {
    singleOutcome: SINGLE_OUTCOME_MESSAGE,
    twoEmptyOutcomes: TWO_EMPTY_MESSAGE,
    oneEmptyOutcome: ONE_EMPTY_MESSAGE,
  },
} as const

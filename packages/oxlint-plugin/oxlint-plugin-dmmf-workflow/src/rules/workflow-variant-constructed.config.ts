import { Schema as S } from 'effect'

export const Options = S.Struct({})

export const UNCONSTRUCTED_EXPECTED =
  'a construction site in this file for every variant the construction declares in its decision and error channels' as const
export const UNCONSTRUCTED_ACTUAL = 'a declared variant that no code in this file builds' as const
export const UNCONSTRUCTED_FIX =
  'build the variant in this file with X(…), new X(…), X.make(…) or an object carrying its _tag, or delete it from the union and from every dispatch over it' as const

export const meta = {
  type: 'problem',
  docs: {
    description:
      "Every variant a workflow construction declares in its decision or error channel must be built in the same file. The channels are the type arguments of Workflow.make, or those of the decider's Result.Result<…, …> return annotation; a variant is a class, a key of a Data.TaggedEnum, or an object type with a literal _tag. A variant whose type is imported rather than declared in this file is out of reach, because this file's AST cannot name it.",
  },
  schema: [Options],
  messages: {
    unconstructedVariant: '{{name}} is unreachable. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.',
  },
} as const

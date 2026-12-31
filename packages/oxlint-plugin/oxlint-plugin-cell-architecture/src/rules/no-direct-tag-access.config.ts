import type { OptionsFromSchema } from '@systemfsoftware/oxlint-rule-options'
import { isRecord, stringArrayOption, stringOption } from '@systemfsoftware/oxlint-rule-options'

export const DEFAULT_EXPECTED =
  'Effect Match API or type guards — Match.tag(value, { Tag1: () => ... }), Result.isSuccess/Result.isFailure, Either.isLeft/Either.isRight, Exit.isSuccess/Exit.isFailure, Option.isSome/Option.isNone' as const
export const DEFAULT_FIX =
  'Replace obj._tag === "X" with Match.tag(obj, { X: () => ... }) or use Result.isSuccess/isFailure, Either.isLeft/isRight, Exit.isSuccess/isFailure, Option.isSome/isNone as appropriate' as const

const OPTIONS_SCHEMA = {
  type: 'object',
  properties: {
    allow: {
      type: 'array',
      items: { type: 'string' },
      description: 'Allowed _tag access expressions (e.g., ["result._tag"])',
    },
    expected: {
      type: 'string',
      description: 'Custom expected message',
    },
    fix: {
      type: 'string',
      description: 'Custom fix message',
    },
  },
  additionalProperties: true,
} as const

const DEFAULTS = {
  allow: [],
  expected: DEFAULT_EXPECTED,
  fix: DEFAULT_FIX,
}

export type Options = OptionsFromSchema<typeof OPTIONS_SCHEMA, keyof typeof DEFAULTS>

export const DEFAULT_OPTIONS: Options = DEFAULTS

const DEFAULT_OPTIONS_LIST: Options[] = [DEFAULT_OPTIONS]

export const optionsOf = (raw: unknown): Options => {
  const record = isRecord(raw) ? raw : {}
  return {
    allow: stringArrayOption(record['allow'], DEFAULT_OPTIONS.allow),
    expected: stringOption(record['expected'], DEFAULT_OPTIONS.expected),
    fix: stringOption(record['fix'], DEFAULT_OPTIONS.fix),
  }
}

export const TAG_NAME = '_tag' as const

export const meta = {
  type: 'problem',
  docs: {
    description: 'Ban direct _tag access. Configurable: expected, fix, allow.',
  },
  schema: [OPTIONS_SCHEMA],
  defaultOptions: DEFAULT_OPTIONS_LIST,
  messages: {
    forbidden: '{{name}} is forbidden. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.',
  },
} as const

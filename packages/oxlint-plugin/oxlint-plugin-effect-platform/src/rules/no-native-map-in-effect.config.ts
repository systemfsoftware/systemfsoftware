import type { OptionsFromSchema } from '@systemfsoftware/oxlint-rule-options'
import { isRecord, stringArrayOption, stringOption } from '@systemfsoftware/oxlint-rule-options'

const OPTIONS_SCHEMA = {
  type: 'object',
  properties: {
    allow: { type: 'array', items: { type: 'string' } },
    expected: { type: 'string' },
    fix: { type: 'string' },
  },
  additionalProperties: true,
} as const

const DEFAULTS = {
  allow: [],
  expected: 'HashMap from effect (HashMap.empty() or HashMap.fromIterable())',
  fix: 'Replace with HashMap.empty() for empty maps, or HashMap.fromIterable(iterable) for maps with initial data',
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

export const EFFECT_SOURCE_PREFIX = 'effect/' as const
export const EFFECT_SCOPED_PREFIX = '@effect/' as const
export const EFFECT_MODULE = 'effect' as const
export const MAP_NAME = 'Map' as const

export const meta = {
  type: 'problem',
  docs: {
    description: 'When Effect is imported, ban native Map (new Map). Use HashMap from effect instead.',
  },
  schema: [OPTIONS_SCHEMA],
  defaultOptions: DEFAULT_OPTIONS_LIST,
  messages: {
    forbiddenMap:
      '{{actual}} is forbidden when Effect is imported. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.',
  },
} as const

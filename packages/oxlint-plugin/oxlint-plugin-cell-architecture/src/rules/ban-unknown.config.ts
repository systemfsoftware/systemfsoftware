import type { OptionsFromSchema } from '@systemfsoftware/oxlint-rule-options'
import { booleanOption, isRecord } from '@systemfsoftware/oxlint-rule-options'

export const NAME = 'unknown' as const

export const EXPECTED =
  'unknown only as a generic default (`<A = unknown>`), a type-predicate parameter (`(u: unknown): u is T`), or a catch binding (`catch (e: unknown)`)' as const

export const ACTUAL = 'unknown used as a type outside those positions' as const

export const FIX =
  'Replace `unknown` with the domain type. Keep `unknown` only in `<A = unknown>`, `(u: unknown): u is T` / `asserts u is T`, or `catch (e: unknown)`.' as const

export const MESSAGE = '{{name}} is forbidden. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.' as const

const OPTIONS_SCHEMA = {
  type: 'object',
  properties: {
    allowGenericDefault: {
      type: 'boolean',
      description: 'Allow unknown as a generic type-parameter default (`<A = unknown>`).',
    },
    allowTypePredicate: {
      type: 'boolean',
      description: 'Allow unknown as a parameter of a type predicate (`(u: unknown): u is T`).',
    },
    allowCatchClause: {
      type: 'boolean',
      description: 'Allow unknown as a catch-clause binding (`catch (e: unknown)`).',
    },
  },
  additionalProperties: true,
} as const

const DEFAULTS = {
  allowGenericDefault: true,
  allowTypePredicate: true,
  allowCatchClause: true,
}

export type Options = OptionsFromSchema<typeof OPTIONS_SCHEMA, keyof typeof DEFAULTS>

export const DEFAULT_OPTIONS: Options = DEFAULTS

const DEFAULT_OPTIONS_LIST: Options[] = [DEFAULT_OPTIONS]

export const optionsOf = (raw: unknown): Options => {
  const record = isRecord(raw) ? raw : {}
  return {
    allowGenericDefault: booleanOption(record['allowGenericDefault'], DEFAULT_OPTIONS.allowGenericDefault),
    allowTypePredicate: booleanOption(record['allowTypePredicate'], DEFAULT_OPTIONS.allowTypePredicate),
    allowCatchClause: booleanOption(record['allowCatchClause'], DEFAULT_OPTIONS.allowCatchClause),
  }
}

export const meta = {
  type: 'problem',
  docs: {
    description: 'Ban unknown except as a generic default, a type-predicate parameter, or a catch binding.',
  },
  schema: [OPTIONS_SCHEMA],
  defaultOptions: DEFAULT_OPTIONS_LIST,
  messages: {
    banned: MESSAGE,
  },
} as const

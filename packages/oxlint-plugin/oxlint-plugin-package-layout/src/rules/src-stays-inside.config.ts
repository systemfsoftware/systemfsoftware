import type { OptionsFromSchema } from '@systemfsoftware/oxlint-rule-options'
import { isRecord, stringArrayOption } from '@systemfsoftware/oxlint-rule-options'

const OPTIONS_SCHEMA = {
  type: 'object',
  properties: {
    aliasPrefixes: { type: 'array', items: { type: 'string' } },
  },
  additionalProperties: true,
} as const

const DEFAULTS = { aliasPrefixes: [] }

export type Options = OptionsFromSchema<typeof OPTIONS_SCHEMA, keyof typeof DEFAULTS>

export const DEFAULT_OPTIONS: Options = DEFAULTS

const DEFAULT_OPTIONS_LIST: Options[] = [DEFAULT_OPTIONS]

export const optionsOf = (raw: unknown): Options => {
  const record = isRecord(raw) ? raw : {}
  return { aliasPrefixes: stringArrayOption(record['aliasPrefixes'], DEFAULT_OPTIONS.aliasPrefixes) }
}

export const meta = {
  type: 'problem',
  docs: {
    description:
      "Nothing outside a src directory imports from inside it. The aliasPrefixes option lists module specifier prefixes that resolve into the file's src directory; empty by default.",
  },
  schema: [OPTIONS_SCHEMA],
  defaultOptions: DEFAULT_OPTIONS_LIST,
  messages: {
    srcFromOutside:
      '`{{specifier}}` is forbidden. Expected: code under `src` is reached only from the same `src`, or through its package name. Actual: `{{specifier}}` reaches into a `src` directory that does not hold this file. Fix: import the package by its own name, move this file into that `src`, or move the imported file out of `src`.',
  },
} as const

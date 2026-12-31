import type { OptionsFromSchema } from '@systemfsoftware/oxlint-rule-options'
import { isRecord, stringOption } from '@systemfsoftware/oxlint-rule-options'

const OPTIONS_SCHEMA = {
  type: 'object',
  properties: {
    stackPackage: { type: 'string' },
  },
  additionalProperties: true,
} as const

const DEFAULTS = { stackPackage: '' }

export type Options = OptionsFromSchema<typeof OPTIONS_SCHEMA, keyof typeof DEFAULTS>

export const DEFAULT_OPTIONS: Options = DEFAULTS

const DEFAULT_OPTIONS_LIST: Options[] = [DEFAULT_OPTIONS]

export const optionsOf = (raw: unknown): Options => {
  const record = isRecord(raw) ? raw : {}
  return { stackPackage: stringOption(record['stackPackage'], DEFAULT_OPTIONS.stackPackage) }
}

export const meta = {
  type: 'problem',
  docs: {
    description:
      'A *.run.ts entry exports only its default Stack(...), which is Alchemy.Stack(...) or Stack(...) imported from the module named by the stackPackage option (empty by default).',
  },
  schema: [OPTIONS_SCHEMA],
  defaultOptions: DEFAULT_OPTIONS_LIST,
  messages: {
    namedExport:
      '`{{name}}` is forbidden. Expected: a `*.run.ts` file exports only its default `Stack(...)`. Actual: `{{name}}` is exported. Fix: remove the `export` keyword so the declaration stays private in this run file.',
    defaultNotStack:
      'The default export is forbidden. Expected: {{expected}}. Actual: `export default {{actual}}`. Fix: {{fix}}.',
  },
} as const

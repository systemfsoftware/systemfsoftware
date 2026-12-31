import type { OptionsFromSchema } from '@systemfsoftware/oxlint-rule-options'
import { isRecord, stringArrayOption, stringOption } from '@systemfsoftware/oxlint-rule-options'

const OPTIONS_SCHEMA = {
  type: 'object',
  properties: {
    wasmImportPatterns: { type: 'array', items: { type: 'string' } },
    expected: { type: 'string' },
    fix: { type: 'string' },
  },
  additionalProperties: true,
} as const

const DEFAULTS = {
  wasmImportPatterns: [/^(@[^/]+\/)?[^/]+-wasm(\/.*)?$/].map((re) => re.source),
  expected: 'Bun.spawn subprocess pool',
  fix:
    'Run each worker in its own OS process (not in a thread of the parent) so each one has its own WASM heap and concurrent init cannot race. A subprocess-per-worker pool with a per-child crash handler (re-dispatch the in-flight work and spawn a replacement) is the standard shape.',
}

export type Options = OptionsFromSchema<typeof OPTIONS_SCHEMA, keyof typeof DEFAULTS>

export const DEFAULT_OPTIONS: Options = DEFAULTS

const DEFAULT_OPTIONS_LIST: Options[] = [DEFAULT_OPTIONS]

export const optionsOf = (raw: unknown): Options => {
  const record = isRecord(raw) ? raw : {}
  return {
    wasmImportPatterns: stringArrayOption(record['wasmImportPatterns'], DEFAULT_OPTIONS.wasmImportPatterns),
    expected: stringOption(record['expected'], DEFAULT_OPTIONS.expected),
    fix: stringOption(record['fix'], DEFAULT_OPTIONS.fix),
  }
}

export const WORKER_NAME = 'Worker' as const

export const meta = {
  type: 'problem',
  docs: {
    description:
      'When a file imports a WASM module (e.g. `*-wasm`), ban new Worker(filePath). Use Bun.spawn for process isolation — WASM global state races on concurrent init across threads of the same OS process and segfaults bun.',
  },
  schema: [OPTIONS_SCHEMA],
  defaultOptions: DEFAULT_OPTIONS_LIST,
  messages: {
    forbiddenNewWorkerWithWasm:
      '{{actual}} is forbidden when a WASM module is imported. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.',
  },
} as const

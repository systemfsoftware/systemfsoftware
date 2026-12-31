import type { OptionsFromSchema } from '@systemfsoftware/oxlint-rule-options'
import { isRecord, stringArrayOption } from '@systemfsoftware/oxlint-rule-options'

const OPTIONS_SCHEMA = {
  type: 'object',
  properties: {
    extraIoModules: { type: 'array', items: { type: 'string' } },
  },
  additionalProperties: true,
} as const

const DEFAULTS = { extraIoModules: [] }

export type Options = OptionsFromSchema<typeof OPTIONS_SCHEMA, keyof typeof DEFAULTS>

export const DEFAULT_OPTIONS: Options = DEFAULTS

const DEFAULT_OPTIONS_LIST: Options[] = [DEFAULT_OPTIONS]

export const optionsOf = (raw: unknown): Options => {
  const record = isRecord(raw) ? raw : {}
  return { extraIoModules: stringArrayOption(record['extraIoModules'], DEFAULT_OPTIONS.extraIoModules) }
}

export const IO_MODULE = new RegExp(
  '^(?:' + [
    '(?:node:)?(?:fs|child_process|net|tls|dgram|dns|http|http2|https|cluster|worker_threads)',
    '@effect/(?:platform-(?:node|bun|node-shared)|sql-pg)',
    '@electric-sql/pglite',
    'pg',
    'postgres',
    'alchemy',
    '@alchemy\\.run/[^/]+',
    '@systemfsoftware/(?:alchemy-stack-layer|effect-gherkin-spec)',
    '@cloudflare/vitest-pool-workers',
    'cloudflare:[^/]+',
    'miniflare',
    'wrangler',
    'workerd',
    'playwright',
    '@playwright/test',
  ].join('|') + ')(?:/.*)?$',
  'u',
)

export const meta = {
  type: 'problem',
  docs: {
    description:
      'A unit test under `src/` that is not an `*.integration.test.ts` or `*.integration.test.tsx` file imports no module that does I/O. The extraIoModules option names any additional packages that perform I/O for the repository that enables the rule.',
  },
  schema: [OPTIONS_SCHEMA],
  defaultOptions: DEFAULT_OPTIONS_LIST,
  messages: {
    ioModule:
      '`{{module}}` does I/O, and a unit test under `src/` does none. Expected: call the decision with plain values and compare its whole answer. If only a real database, Worker or browser can show the behaviour, add a scenario to the application folder that ships it.',
  },
} as const

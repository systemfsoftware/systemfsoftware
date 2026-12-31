import type { OptionsFromSchema } from '@systemfsoftware/oxlint-rule-options'
import { isRecord, optionalStringArrayOption } from '@systemfsoftware/oxlint-rule-options'

const OPTIONS_SCHEMA = {
  type: 'object',
  properties: {
    folders: { type: 'array', items: { type: 'string' } },
    allowedFiles: { type: 'array', items: { type: 'string' } },
  },
  additionalProperties: true,
} as const

export type Options = OptionsFromSchema<typeof OPTIONS_SCHEMA>

export const optionsOf = (raw: unknown): Options => {
  const record = isRecord(raw) ? raw : {}
  return {
    folders: optionalStringArrayOption(record['folders']),
    allowedFiles: optionalStringArrayOption(record['allowedFiles']),
  }
}

export const ENTRY_MODULE = 'cloudflare:workers' as const
export const ENTRY_CLASS = 'WorkerEntrypoint' as const

export const meta = {
  type: 'problem',
  docs: {
    description:
      'A deployed Worker source file named by the folders option default-exports a WorkerEntrypoint class only when it declares an event handler method. Files matching the allowedFiles option are exempt. The folders option is required: it lists folder patterns relative to the repository root, with * matching one path segment.',
  },
  schema: [OPTIONS_SCHEMA],
  messages: {
    workerEntryWithoutHandler:
      '`{{name}}` is forbidden. Expected: a default-exported class extending `WorkerEntrypoint` from `cloudflare:workers` declares an event handler method, or a default object provides a `fetch` handler. Actual: `{{name}}` extends `{{base}}` and declares no event handler method, which Cloudflare refuses to upload. Fix: add a `fetch` handler method to the class, or export a default object with a `fetch` handler instead.',
    configurationError:
      '`worker-entry-has-handler` requires the `folders` option: a list of folder patterns holding deployed Worker source, for example ["workers/*/src"], because the rule cannot tell which files declare deployed Workers without it. `*` matches one path segment.',
  },
} as const

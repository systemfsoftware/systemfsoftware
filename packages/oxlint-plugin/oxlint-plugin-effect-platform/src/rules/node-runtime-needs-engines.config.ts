export const NODE_GLOBAL_NAMES: ReadonlySet<string> = new Set([
  '__dirname',
  '__filename',
  'Buffer',
  'clearImmediate',
  'exports',
  'global',
  'module',
  'process',
  'require',
  'setImmediate',
])

export const GLOBAL_OBJECT_NAMES: ReadonlySet<string> = new Set(['global', 'globalThis'])

export const GLOBAL_READ_CALLEES: ReadonlySet<string> = new Set([
  'Object.getOwnPropertyDescriptor',
  'Reflect.get',
  'Reflect.getOwnPropertyDescriptor',
])

export const IMPORT_META_NODE_MEMBERS: ReadonlySet<string> = new Set(['dirname', 'filename', 'resolve'])

export const NODE_BUILTIN_PREFIX = /^node:/u

export const BARE_NODE_BUILTIN =
  /^(?:assert|async_hooks|buffer|child_process|cluster|console|constants|crypto|dgram|diagnostics_channel|dns|domain|events|fs|http|http2|https|inspector|module|net|os|path|perf_hooks|process|punycode|querystring|readline|repl|stream|string_decoder|sys|timers|tls|trace_events|tty|url|util|v8|vm|wasi|worker_threads|zlib)(?:\/.*)?$/u

export const TEST_FILE_PATH = /(^|\/)(?:__tests__|tests)\/|\.(?:test|spec)\.[cm]?[jt]sx?$/u

export const isTestFilePath = (filename: string): boolean => TEST_FILE_PATH.test(filename.replaceAll('\\', '/'))

export interface EnginesClause {
  readonly atLeast: boolean
  readonly major: number
  readonly minor: number
  readonly patch: number
}

const ENGINES_CLAUSE = /^(?:\^|>=)(\d+)\.(\d+)\.(\d+)$/u

export const parseEnginesRange = (value: string): readonly EnginesClause[] | null => {
  const clauses: EnginesClause[] = []
  for (const text of value.split('||')) {
    const trimmed = text.trim()
    const match = ENGINES_CLAUSE.exec(trimmed)
    if (match === null) return null
    clauses.push({
      atLeast: trimmed.startsWith('>='),
      major: Number(match[1]),
      minor: Number(match[2]),
      patch: Number(match[3]),
    })
  }
  return clauses.length === 0 ? null : clauses
}

export const SUGGESTED_RANGE = '^22.22.2 || ^24.15.0 || >=26.0.0' as const

export const NODE_RUNTIME_MESSAGE =
  '{{api}} in a package with no engines.node is forbidden. Expected: {{manifest}} declares the Node lines it supports. Actual: {{api}} reaches the Node runtime and {{manifest}} declares no engines.node. Fix: add "engines": { "node": "{{range}}" } to {{manifest}}.' as const

export const MALFORMED_ENGINES_MESSAGE =
  'A malformed engines.node is forbidden. Expected: ^M.m.p or >=M.m.p clauses joined by ||. Actual: {{manifest}} declares "{{value}}". Fix: write it in that form, for example "{{range}}".' as const

export const meta = {
  type: 'problem',
  docs: {
    description:
      'A package that reaches the Node runtime through a builtin module, a Node global, a static global-object key, or import.meta must declare engines.node in its nearest package.json, because its tests run on every non-EOL Node line that range admits. Test files and fixtures of a package that ships are outside the rule; a private package ships nothing, so its tests are its code.',
  },
  schema: [],
  messages: {
    nodeRuntimeNeedsEngines: NODE_RUNTIME_MESSAGE,
    malformedEngines: MALFORMED_ENGINES_MESSAGE,
  },
} as const

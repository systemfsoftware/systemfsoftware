import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const isAgent = process.env['AGENT'] !== undefined
const isCI = !isAgent && typeof process.env['CI'] === 'string' && process.env['CI'].length > 0

const envConcurrency = process.env['STRYKER_CONCURRENCY'] ??
  (isAgent ? '50%' : isCI ? '100%' : undefined)

const EXCLUDED_DIRS = new Set([
  '__fixtures__',
  '__mocks__',
  '__tests__',
  'node_modules',
  'test-types',
  'tests',
])
const SOURCE_FILE = /\.[cm]?[jt]sx?$/
const TEST_FILE = /\.(?:test|spec|tst)\.[cm]?[jt]sx?$/
const DECLARATION_FILE = /\.d\.[cm]?[jt]sx?$/
const IMPORT_FROM = /\bimport\s+(?:type\s+)?([^;'"]*?)\s+from\s*['"]([^'"]+)['"]/g

const isWorkflowModule = (source = '') =>
  source === '@systemfsoftware/effect-cell-types' || source.startsWith('@systemfsoftware/effect-cell-types/')

const isMachineModule = (source = '') =>
  source === '@systemfsoftware/effect-machine' || source.startsWith('@systemfsoftware/effect-machine/')

const sourceFilesOf = (directory = '') => {
  const files = []
  const pending = [directory]
  while (pending.length > 0) {
    const current = pending.pop()
    const entries = (() => {
      try {
        return current === undefined ? [] : readdirSync(current, { withFileTypes: true })
      } catch {
        return []
      }
    })()
    for (const entry of entries) {
      const path = join(current ?? '', entry.name)
      if (entry.isDirectory()) {
        if (!EXCLUDED_DIRS.has(entry.name)) pending.push(path)
        continue
      }
      if (
        !entry.isFile() || !SOURCE_FILE.test(entry.name) || TEST_FILE.test(entry.name) ||
        DECLARATION_FILE.test(entry.name)
      ) continue
      files.push(path)
    }
  }
  return files
}

const namedSpecifiersOf = (clause = '') => {
  const open = clause.indexOf('{')
  const close = clause.lastIndexOf('}')
  if (open === -1 || close === -1) return []
  return clause.slice(open + 1, close).split(',').flatMap((part) => {
    const trimmed = part.trim()
    if (trimmed.length === 0 || /^type\s/u.test(trimmed)) return []
    const match = /^([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/u.exec(trimmed)
    return match === null ? [] : [{ imported: match[1], local: match[2] ?? match[1] }]
  })
}

const namespaceAliasOf = (clause = '') => {
  const match = /^\*\s+as\s+([A-Za-z_$][\w$]*)$/u.exec(clause.trim())
  return match?.[1] ?? null
}

const escapeRegExp = (value = '') => value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')

const callsMember = (text = '', root = '', member = '') =>
  new RegExp(`(?<![\\w$.])${escapeRegExp(root)}\\.${member}\\s*\\(`, 'u').test(text)

const callsNamespaceMember = (text = '', root = '', moduleName = '', member = '') =>
  new RegExp(`(?<![\\w$.])${escapeRegExp(root)}\\.${moduleName}\\.${member}\\s*\\(`, 'u').test(text)

const hasConstructorBoundary = (file = '') => {
  const text = (() => {
    try {
      return readFileSync(file, 'utf8')
    } catch {
      return null
    }
  })()
  if (text === null) return false
  const workflows = new Set()
  const machines = new Set()
  const workflowNamespaces = new Set()
  const machineNamespaces = new Set()
  for (const match of text.matchAll(IMPORT_FROM)) {
    const clause = match[1] ?? ''
    const source = match[2] ?? ''
    if (isWorkflowModule(source)) {
      const namespace = namespaceAliasOf(clause)
      if (namespace !== null) workflowNamespaces.add(namespace)
      for (const specifier of namedSpecifiersOf(clause)) {
        if (specifier.imported === 'Workflow') workflows.add(specifier.local)
      }
    } else if (isMachineModule(source)) {
      const namespace = namespaceAliasOf(clause)
      if (namespace !== null) machineNamespaces.add(namespace)
      for (const specifier of namedSpecifiersOf(clause)) {
        if (specifier.imported === 'Machine') machines.add(specifier.local)
      }
    }
  }
  for (const local of workflows) {
    if (callsMember(text, local, 'make')) return true
  }
  for (const local of machines) {
    if (callsMember(text, local, 'define')) return true
  }
  for (const local of workflowNamespaces) {
    if (callsNamespaceMember(text, local, 'Workflow', 'make')) return true
  }
  for (const local of machineNamespaces) {
    if (callsNamespaceMember(text, local, 'Machine', 'define')) return true
  }
  return false
}

const discoverMutationTargets = () => {
  const root = process.cwd()
  const targets = sourceFilesOf(join(root, 'src'))
    .filter(hasConstructorBoundary)
    .map((file) => relative(root, file).split(sep).join('/'))
    .sort()
  if (targets.length === 0) {
    throw new Error(
      `@systemfsoftware/stryker-config: no Workflow.make or Machine.define constructor boundary under ${
        join(root, 'src')
      }`,
    )
  }
  return Object.freeze(targets)
}

export const workflowMutate = discoverMutationTargets()

export const sharedConfig = {
  packageManager: 'pnpm',
  reporters: isAgent || isCI ? ['json', 'html'] : ['progress', 'html', 'json'],
  htmlReporter: { fileName: 'reports/mutation/mutation.html' },
  jsonReporter: { fileName: 'reports/mutation/mutation.json' },
  coverageAnalysis: 'perTest',
  incremental: true,
  incrementalFile: 'reports/stryker-incremental.json',
  ignorePatterns: ['reports', 'coverage'],
  disableBail: true,
  cleanTempDir: 'always',
  thresholds: { high: 100, low: 80, break: 100 },
  mutate: [...workflowMutate],
  ...(envConcurrency !== undefined ? { concurrency: envConcurrency } : {}),
}

import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { builtinModules } from 'node:module'
import { dirname, isAbsolute, join, resolve, sep } from 'node:path'
import type { PathMapping, ResolutionOptions } from './tsconfig.js'

export type LibraryPackageName = '@systemfsoftware/effect-machine' | 'effect' | 'drizzle-orm'

export type ResolvedModule =
  | { readonly kind: 'workspace'; readonly file: string; readonly packageName: string | null }
  | { readonly kind: 'library'; readonly packageName: LibraryPackageName; readonly subpath: string }
  | { readonly kind: 'external'; readonly packageName: string }
  | { readonly kind: 'unresolved'; readonly specifier: string; readonly reason: string }

interface Manifest {
  readonly name: string | undefined
  readonly exports: unknown
  readonly imports: unknown
  readonly module: string | undefined
  readonly main: string | undefined
  readonly types: string | undefined
  readonly typings: string | undefined
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const stringOf = (value: unknown): string | undefined => typeof value === 'string' ? value : undefined

const realOf = (path: string): string => {
  try {
    return realpathSync(path)
  } catch {
    return resolve(path)
  }
}

const isFile = (path: string): boolean => {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

const isDirectory = (path: string): boolean => {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

const listDirectory = (directory: string) => {
  try {
    return readdirSync(directory, { withFileTypes: true, encoding: 'utf8' })
  } catch {
    return undefined
  }
}

const TS_EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts', '.d.ts', '.d.mts', '.d.cts'] as const

const isTypeScriptPath = (path: string): boolean => TS_EXTENSIONS.some((extension) => path.endsWith(extension))

// The files `tsc` reads for a specifier with an extension: `./a.js` may be `a.ts`, and `./a.ts` in a
// declaration file is `a.d.ts`.
const swapsOf = (path: string): readonly string[] => {
  const match = /^(.*)\.([cm]?)[jt]s$/.exec(path)
  if (match === null) return []
  const [, stem, flavour] = match
  return [`${stem ?? ''}.${flavour ?? ''}ts`, `${stem ?? ''}.tsx`, `${stem ?? ''}.d.${flavour ?? ''}ts`]
}

const fileCandidatesOf = (path: string): readonly string[] => [
  ...swapsOf(path),
  ...(isTypeScriptPath(path) ? [path] : []),
  ...TS_EXTENSIONS.map((extension) => `${path}${extension}`),
]

const indexCandidatesOf = (path: string): readonly string[] =>
  TS_EXTENSIONS.map((extension) => join(path, `index${extension}`))

// The one `paths` pattern tsc uses for a specifier: an exact one, else the longest prefix. When none of
// its targets exists tsc does not try another pattern.
const patternMatchOf = (paths: readonly PathMapping[], specifier: string) => {
  let best: { readonly mapping: PathMapping; readonly prefix: number; readonly captured: string } | undefined
  for (const mapping of paths) {
    const star = mapping.pattern.indexOf('*')
    if (star < 0) {
      if (mapping.pattern === specifier) return { mapping, captured: '' }
      continue
    }
    const prefix = mapping.pattern.slice(0, star)
    const suffix = mapping.pattern.slice(star + 1)
    if (
      !specifier.startsWith(prefix) || !specifier.endsWith(suffix) ||
      specifier.length < prefix.length + suffix.length || (best !== undefined && prefix.length <= best.prefix)
    ) continue
    best = {
      mapping,
      prefix: prefix.length,
      captured: specifier.slice(prefix.length, specifier.length - suffix.length),
    }
  }
  return best
}

const packagePartsOf = (specifier: string): { readonly name: string; readonly subpath: string } | null => {
  if (specifier === '' || specifier.startsWith('.') || specifier.startsWith('/') || specifier.startsWith('#')) {
    return null
  }
  if (specifier.includes(':')) return null
  const parts = specifier.split('/')
  const size = specifier.startsWith('@') ? 2 : 1
  const name = parts.slice(0, size).join('/')
  if (name === '' || (size === 2 && (parts[1] ?? '') === '')) return null
  const rest = parts.slice(size).join('/')
  return { name, subpath: rest === '' ? '.' : `./${rest}` }
}

const DEFAULT_CONDITIONS = [
  '@systemfsoftware/source',
  'source',
  'import',
  'module',
  'default',
  'types',
  'require',
  'node',
] as const

const conditionsOf = (customConditions: readonly string[]): readonly string[] => {
  const conditions: string[] = []
  for (const condition of [...customConditions, ...DEFAULT_CONDITIONS]) {
    if (!conditions.includes(condition)) conditions.push(condition)
  }
  return conditions
}

const flattenTargets = (value: unknown, stem: string, conditions: readonly string[]): readonly string[] => {
  if (typeof value === 'string') return [value.replaceAll('*', stem)]
  if (Array.isArray(value)) return value.flatMap((item) => flattenTargets(item, stem, conditions))
  if (!isRecord(value)) return []
  const targets: string[] = []
  for (const condition of conditions) {
    if (condition in value) targets.push(...flattenTargets(value[condition], stem, conditions))
  }
  return targets
}

const exportTargetsOf = (
  exportsField: unknown,
  subpath: string,
  conditions: readonly string[],
): readonly string[] => {
  if (exportsField === undefined) return []
  const keyed = isRecord(exportsField) &&
    Object.keys(exportsField).some((key) => key.startsWith('.') || key.startsWith('#'))
  if (!keyed) return subpath === '.' ? flattenTargets(exportsField, '', conditions) : []
  if (!isRecord(exportsField)) return []
  if (subpath in exportsField) return flattenTargets(exportsField[subpath], '', conditions)
  let best:
    | { readonly prefix: number; readonly suffix: number; readonly target: unknown; readonly stem: string }
    | undefined
  for (const [key, value] of Object.entries(exportsField)) {
    const star = key.indexOf('*')
    if (star < 0) continue
    const prefix = key.slice(0, star)
    const suffix = key.slice(star + 1)
    if (!subpath.startsWith(prefix) || !subpath.endsWith(suffix) || subpath.length < prefix.length + suffix.length) {
      continue
    }
    const stem = subpath.slice(prefix.length, subpath.length - suffix.length)
    if (
      best === undefined || prefix.length > best.prefix ||
      (prefix.length === best.prefix && suffix.length > best.suffix)
    ) {
      best = { prefix: prefix.length, suffix: suffix.length, target: value, stem }
    }
  }
  return best === undefined ? [] : flattenTargets(best.target, best.stem, conditions)
}

const manifestOf = (directory: string): Manifest | undefined => {
  const path = join(directory, 'package.json')
  if (!isFile(path)) return undefined
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'))
    if (!isRecord(parsed)) return undefined
    return {
      name: stringOf(parsed['name']),
      exports: parsed['exports'],
      imports: parsed['imports'],
      module: stringOf(parsed['module']),
      main: stringOf(parsed['main']),
      types: stringOf(parsed['types']),
      typings: stringOf(parsed['typings']),
    }
  } catch {
    return undefined
  }
}

const findWorkspaceRoot = (startDirectory: string): string => {
  let directory = resolve(startDirectory)
  for (;;) {
    if (existsSync(join(directory, 'pnpm-workspace.yaml'))) return directory
    const parent = dirname(directory)
    if (parent === directory) return resolve(startDirectory)
    directory = parent
  }
}

const workspacePatternsOf = (workspaceRoot: string): readonly string[] => {
  let text: string
  try {
    text = readFileSync(join(workspaceRoot, 'pnpm-workspace.yaml'), 'utf8')
  } catch {
    return []
  }
  const lines = text.split('\n')
  const start = lines.findIndex((line) => /^packages\s*:/.test(line))
  if (start < 0) return []
  const patterns: string[] = []
  for (let index = start + 1; index < lines.length; index += 1) {
    const line = lines[index] ?? ''
    const trimmed = line.trim()
    if (trimmed === '' || trimmed.startsWith('#')) continue
    if (!/^\s/.test(line)) break
    const match = /^\s*-\s*(.+?)\s*$/.exec(line)
    if (match === null) continue
    let value = match[1] ?? ''
    if (
      (value.startsWith("'") && value.endsWith("'")) ||
      (value.startsWith('"') && value.endsWith('"'))
    ) value = value.slice(1, -1)
    if (value === '' || value.startsWith('!')) continue
    patterns.push(value)
  }
  return patterns
}

const segmentMatcher = (segment: string): RegExp =>
  new RegExp(`^${segment.replace(/[.+^${}()|[\]\\]/g, '\\$&').replaceAll('*', '[^/]*')}$`)

const expandWorkspaceDirectories = (workspaceRoot: string, patterns: readonly string[]): readonly string[] => {
  const directories = new Set<string>()
  for (const pattern of patterns) {
    const segments = pattern.replaceAll('\\', '/').replace(/^\.\//, '').replace(/\/+$/, '').split('/').filter((part) =>
      part !== '' && part !== '.'
    )
    const walkPattern = (base: string, index: number): readonly string[] => {
      if (index >= segments.length) return [base]
      const segment = segments[index] ?? ''
      if (!segment.includes('*')) return walkPattern(join(base, segment), index + 1)
      const regex = segmentMatcher(segment)
      const entries = listDirectory(base)
      if (entries === undefined) return []
      const found: string[] = []
      for (const entry of entries) {
        if (!entry.isDirectory() || !regex.test(entry.name)) continue
        found.push(...walkPattern(join(base, entry.name), index + 1))
      }
      return found
    }
    for (const directory of walkPattern(workspaceRoot, 0)) {
      if (isFile(join(directory, 'package.json'))) directories.add(resolve(directory))
    }
  }
  return [...directories]
}

const LIBRARY_PACKAGES = [
  '@systemfsoftware/effect-machine',
  'effect',
  'drizzle-orm',
] as const

const libraryPackageOf = (name: string): LibraryPackageName | undefined =>
  LIBRARY_PACKAGES.find((candidate) => candidate === name)

export class Resolver {
  readonly workspaceRoot: string
  private readonly rootDir: string
  private readonly paths: readonly PathMapping[]
  private readonly baseUrl: string | undefined
  private readonly fileCache = new Map<string, string | undefined>()
  private readonly manifestCache = new Map<string, Manifest | undefined>()
  private readonly resolutionCache = new Map<string, ResolvedModule>()
  private readonly workspacePackagesCache: Map<string, string> | undefined
  private readonly conditions: readonly string[]

  constructor(rootDir: string, options: ResolutionOptions) {
    this.rootDir = resolve(rootDir)
    this.paths = options.paths
    this.baseUrl = options.baseUrl
    this.conditions = conditionsOf(options.customConditions)
    this.workspaceRoot = findWorkspaceRoot(this.rootDir)
    const packages = new Map<string, string>()
    if (this.workspaceRoot === this.rootDir || isDirectory(this.workspaceRoot)) {
      for (const directory of expandWorkspaceDirectories(this.workspaceRoot, workspacePatternsOf(this.workspaceRoot))) {
        const manifest = this.manifestIn(directory)
        if (manifest?.name !== undefined) packages.set(manifest.name, directory)
      }
    }
    const own = this.manifestIn(this.rootDir)
    if (own?.name !== undefined) packages.set(own.name, this.rootDir)
    this.workspacePackagesCache = packages
  }

  private manifestIn(directory: string): Manifest | undefined {
    if (!this.manifestCache.has(directory)) this.manifestCache.set(directory, manifestOf(directory))
    return this.manifestCache.get(directory)
  }

  packageNameOfFile(file: string): string | null {
    let directory = dirname(realOf(file))
    for (;;) {
      const manifest = this.manifestIn(directory)
      if (manifest?.name !== undefined) return manifest.name
      const parent = dirname(directory)
      if (parent === directory) return null
      directory = parent
    }
  }

  isInWorkspace(path: string): boolean {
    const real = realOf(path)
    const root = realOf(this.workspaceRoot)
    return real === root || real.startsWith(`${root}${sep}`)
  }

  fileAt(path: string): string | undefined {
    const absolute = resolve(path)
    const cached = this.fileCache.get(absolute)
    if (cached !== undefined || this.fileCache.has(absolute)) return cached
    // A directory answers with the entry of its own `package.json`, then with its index.
    const found = fileCandidatesOf(absolute).find(isFile) ?? this.directoryCandidatesOf(absolute).find(isFile)
    const value = found === undefined ? undefined : realOf(found)
    this.fileCache.set(absolute, value)
    return value
  }

  private directoryCandidatesOf(directory: string): readonly string[] {
    const manifest = this.manifestIn(directory)
    const entries = [manifest?.types, manifest?.typings, manifest?.main].filter((entry) => entry !== undefined)
    return [
      ...entries.flatMap((entry) => fileCandidatesOf(resolve(directory, entry))),
      ...indexCandidatesOf(directory),
    ]
  }

  resolve(specifier: string, fromFile: string): ResolvedModule {
    const realFrom = realOf(fromFile)
    const key = `${realFrom}\0${specifier}`
    const cached = this.resolutionCache.get(key)
    if (cached !== undefined) return cached
    const resolved = this.resolveUncached(specifier, realFrom)
    this.resolutionCache.set(key, resolved)
    return resolved
  }

  private classifyFile(file: string): ResolvedModule {
    if (this.isInWorkspace(file)) {
      return { kind: 'workspace', file, packageName: this.packageNameOfFile(file) }
    }
    return { kind: 'external', packageName: this.packageNameOfFile(file) ?? '' }
  }

  private resolveUncached(specifier: string, fromFile: string): ResolvedModule {
    if (specifier.startsWith('.') || specifier.startsWith('/') || isAbsolute(specifier)) {
      return this.resolveTarget(specifier, resolve(dirname(fromFile), specifier)) ??
        { kind: 'unresolved', specifier, reason: 'the file does not exist' }
    }
    const mapped = this.resolveTsconfigPath(specifier)
    if (mapped !== undefined) return mapped
    // A runtime's own module (`node:fs`, `cloudflare:workers`, `virtual:x`) or a bundler asset (`./a.sql?raw`).
    if (specifier.includes(':') || specifier.includes('?')) return { kind: 'external', packageName: specifier }
    if (specifier.startsWith('#')) return this.resolveSubpathImport(specifier, fromFile)
    const parts = packagePartsOf(specifier)
    if (parts === null) return { kind: 'unresolved', specifier, reason: 'not a module specifier' }
    if (builtinModules.includes(specifier) || builtinModules.includes(parts.name)) {
      return { kind: 'external', packageName: specifier }
    }
    const library = libraryPackageOf(parts.name)
    if (library !== undefined) {
      return { kind: 'library', packageName: library, subpath: parts.subpath === '.' ? '' : parts.subpath.slice(2) }
    }
    const workspace = this.workspacePackagesCache?.get(parts.name)
    if (workspace !== undefined) {
      const manifest = this.manifestIn(workspace)
      if (manifest === undefined) {
        return { kind: 'unresolved', specifier, reason: `package ${parts.name} has no readable package.json` }
      }
      const file = this.resolvePackageEntry(workspace, manifest, parts.subpath)
      if (file === undefined) {
        return { kind: 'unresolved', specifier, reason: `package ${parts.name} exports no readable TypeScript entry` }
      }
      return this.classifyFile(file)
    }
    const installed = this.resolveInstalled(parts.name, fromFile)
    if (installed === undefined) {
      // Types without a package: the runtime provides the module (`vscode`, `bun`), so there is nothing to read.
      const types = `@types/${parts.name.replace(/^@/, '').replace('/', '__')}`
      if (this.resolveInstalled(types, fromFile) !== undefined) return { kind: 'external', packageName: parts.name }
      return {
        kind: 'unresolved',
        specifier,
        reason: `package ${parts.name} is not a workspace package and is not installed`,
      }
    }
    if (this.isInWorkspace(installed) && !installed.split(sep).includes('node_modules')) {
      const manifest = this.manifestIn(installed)
      if (manifest === undefined) {
        return { kind: 'unresolved', specifier, reason: `package ${parts.name} has no readable package.json` }
      }
      const file = this.resolvePackageEntry(installed, manifest, parts.subpath)
      if (file === undefined) {
        return { kind: 'unresolved', specifier, reason: `package ${parts.name} exports no readable TypeScript entry` }
      }
      return this.classifyFile(file)
    }
    return { kind: 'external', packageName: parts.name }
  }

  /** A `#name` specifier, read from the `imports` field of the nearest `package.json`. */
  private resolveSubpathImport(specifier: string, fromFile: string): ResolvedModule {
    let directory = dirname(fromFile)
    let manifest = this.manifestIn(directory)
    while (manifest === undefined && dirname(directory) !== directory) {
      directory = dirname(directory)
      manifest = this.manifestIn(directory)
    }
    for (const target of exportTargetsOf(manifest?.imports, specifier, this.conditions)) {
      if (!target.startsWith('./')) return this.resolveUncached(target, fromFile)
      const file = this.fileAt(resolve(directory, target))
      if (file !== undefined) return this.classifyFile(file)
    }
    return { kind: 'unresolved', specifier, reason: 'no package.json imports entry reaches a file' }
  }

  private resolveTarget(specifier: string, target: string): ResolvedModule | undefined {
    const file = this.fileAt(target)
    if (file !== undefined) return this.classifyFile(file)
    // Data and style files (`.json`, `.css`) hold no constructor; a script that is not TypeScript may.
    if (isFile(target) && !/\.[cm]?jsx?$/.test(target)) return { kind: 'external', packageName: specifier }
    return undefined
  }

  /** The `paths` targets in order, or `baseUrl` when no pattern matches. */
  private resolveTsconfigPath(specifier: string): ResolvedModule | undefined {
    const match = patternMatchOf(this.paths, specifier)
    const targets = match === undefined
      ? this.baseUrl === undefined ? [] : [resolve(this.baseUrl, specifier)]
      : match.mapping.targets.map((target) => target.replace('*', match.captured))
    for (const target of targets) {
      const resolved = this.resolveTarget(specifier, target)
      if (resolved !== undefined) return resolved
    }
    return undefined
  }

  private resolveInstalled(packageName: string, fromFile: string): string | undefined {
    let directory = dirname(fromFile)
    for (;;) {
      const candidate = join(directory, 'node_modules', packageName)
      if (isDirectory(candidate)) return realOf(candidate)
      const parent = dirname(directory)
      if (parent === directory) return undefined
      directory = parent
    }
  }

  private resolvePackageEntry(directory: string, manifest: Manifest, subpath: string): string | undefined {
    const targets = exportTargetsOf(manifest.exports, subpath, this.conditions)
    const fallbacks = subpath === '.'
      ? [manifest.module, manifest.main, manifest.types, manifest.typings, './index.ts', './index.js']
      : [subpath]
    for (const relativePath of [...targets, ...fallbacks]) {
      if (relativePath === undefined) continue
      const file = this.fileAt(resolve(directory, relativePath))
      if (file !== undefined) return file
    }
    return undefined
  }
}

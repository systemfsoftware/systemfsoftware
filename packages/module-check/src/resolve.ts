import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { builtinModules } from 'node:module'
import { dirname, isAbsolute, join, resolve, sep } from 'node:path'
import { isRecord } from './ast.js'
import { exportEntriesOf, exportTargetsOf } from './export-targets.js'
import { isFile } from './is-file.js'
import { type PathMapping, patternMatchOf, type ResolutionOptions } from './tsconfig.js'
import { workspaceDirectoriesOf } from './workspace-directories.js'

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
  readonly bin: unknown
  readonly module: string | undefined
  readonly main: string | undefined
  readonly types: string | undefined
  readonly typings: string | undefined
}

const stringOf = (value: unknown): string | undefined => typeof value === 'string' ? value : undefined

const realOf = (path: string): string => {
  try {
    return realpathSync(path)
  } catch {
    return resolve(path)
  }
}

const isDirectory = (path: string): boolean => {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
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
      bin: parsed['bin'],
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
  private readonly realCache = new Map<string, string>()
  private readonly manifestCache = new Map<string, Manifest | undefined>()
  private readonly resolutionCache = new Map<string, ResolvedModule>()
  private readonly workspacePackagesCache: Map<string, string> | undefined
  private readonly customConditions: readonly string[]

  constructor(rootDir: string, options: ResolutionOptions) {
    this.rootDir = resolve(rootDir)
    this.paths = options.paths
    this.baseUrl = options.baseUrl
    this.customConditions = options.customConditions
    this.workspaceRoot = findWorkspaceRoot(this.rootDir)
    const packages = new Map<string, string>()
    if (this.workspaceRoot === this.rootDir || isDirectory(this.workspaceRoot)) {
      for (const directory of workspaceDirectoriesOf(this.workspaceRoot)) {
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

  private realOf(path: string): string {
    const cached = this.realCache.get(path)
    if (cached !== undefined) return cached
    const real = realOf(path)
    this.realCache.set(path, real)
    return real
  }

  packageNameOfFile(file: string): string | null {
    let directory = dirname(this.realOf(file))
    for (;;) {
      const manifest = this.manifestIn(directory)
      if (manifest?.name !== undefined) return manifest.name
      const parent = dirname(directory)
      if (parent === directory) return null
      directory = parent
    }
  }

  isInWorkspace(path: string): boolean {
    const real = this.realOf(path)
    const root = this.realOf(this.workspaceRoot)
    return real === root || real.startsWith(`${root}${sep}`)
  }

  fileAt(path: string): string | undefined {
    const absolute = resolve(path)
    const cached = this.fileCache.get(absolute)
    if (cached !== undefined || this.fileCache.has(absolute)) return cached
    // A directory answers with the entry of its own `package.json`, then with its index.
    const found = fileCandidatesOf(absolute).find(isFile) ?? this.directoryCandidatesOf(absolute).find(isFile)
    const value = found === undefined ? undefined : this.realOf(found)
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

  /** What the manifest in `directory` gives other packages to run or import, by entry, as paths relative to it. */
  entryTargetsOf(directory: string): readonly (readonly [string, readonly string[]])[] {
    const manifest = this.manifestIn(directory)
    if (manifest === undefined) return []
    const bin = typeof manifest.bin === 'string' ? { bin: manifest.bin } : isRecord(manifest.bin) ? manifest.bin : {}
    const commands = Object.entries(bin).flatMap(([name, target]) =>
      typeof target === 'string' ? [[`bin ${name}`, [target]] as const] : []
    )
    if (manifest.exports !== undefined) {
      return [...commands, ...exportEntriesOf(manifest.exports, this.customConditions)]
    }
    const mains = [manifest.module, manifest.main, manifest.types, manifest.typings].filter((main) =>
      main !== undefined
    )
    return mains.length === 0 ? commands : [...commands, ['.', mains]]
  }

  resolve(specifier: string, fromFile: string): ResolvedModule {
    const realFrom = this.realOf(fromFile)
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
    for (const target of exportTargetsOf(manifest?.imports, specifier, this.customConditions)) {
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
      if (isDirectory(candidate)) return this.realOf(candidate)
      const parent = dirname(directory)
      if (parent === directory) return undefined
      directory = parent
    }
  }

  private resolvePackageEntry(directory: string, manifest: Manifest, subpath: string): string | undefined {
    const targets = exportTargetsOf(manifest.exports, subpath, this.customConditions)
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

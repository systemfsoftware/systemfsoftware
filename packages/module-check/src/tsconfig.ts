import { spawnSync } from 'node:child_process'
import { statSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'

export interface PathMapping {
  readonly pattern: string
  readonly target: string
}

export interface ProjectConfig {
  readonly tsconfigPath: string
  readonly rootDir: string
  readonly files: readonly string[]
  readonly paths: readonly PathMapping[]
  readonly customConditions: readonly string[]
}

export type ProjectConfigResult =
  | { readonly ok: true; readonly config: ProjectConfig }
  | { readonly ok: false; readonly message: string }

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const stringOf = (value: unknown): string | undefined => typeof value === 'string' ? value : undefined

const stringList = (value: unknown): readonly string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []

const TS_EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts'] as const

const isTypeScriptFile = (path: string): boolean => TS_EXTENSIONS.some((extension) => path.endsWith(extension))

const isFile = (path: string): boolean => {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

const tscOf = (rootDir: string): string | undefined => {
  let directory = resolve(rootDir)
  for (;;) {
    const name = process.platform === 'win32' ? 'tsc.cmd' : 'tsc'
    const candidate = join(directory, 'node_modules', '.bin', name)
    if (isFile(candidate)) return candidate
    const parent = dirname(directory)
    if (parent === directory) return undefined
    directory = parent
  }
}

type ShowConfigRead =
  | { readonly ok: true; readonly value: Readonly<Record<string, unknown>> }
  | { readonly ok: false; readonly message: string }

const readShowConfig = (tscPath: string, configPath: string): ShowConfigRead => {
  const result = spawnSync(tscPath, ['--showConfig', '-p', configPath], {
    cwd: dirname(configPath),
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  })
  if (result.error !== undefined) {
    return { ok: false, message: `cannot run tsc --showConfig at ${tscPath}: ${result.error.message}` }
  }
  const stdout = result.stdout ?? ''
  const stderr = result.stderr ?? ''
  if (result.status !== 0) {
    const raw = [stderr.trim(), stdout.trim()].filter((part) => part !== '').join('\n')
    const status = result.status === null ? '' : ` (exit ${String(result.status)})`
    return { ok: false, message: `tsc --showConfig failed for ${configPath}${status}: ${raw}` }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(stdout)
  } catch (error) {
    const raw = stdout.trim()
    return {
      ok: false,
      message: `tsc --showConfig printed unreadable JSON for ${configPath}: ${
        error instanceof Error ? error.message : String(error)
      }\n${raw}`,
    }
  }
  if (!isRecord(parsed)) {
    return { ok: false, message: `tsc --showConfig printed no config object for ${configPath}: ${stdout.trim()}` }
  }
  return { ok: true, value: parsed }
}

interface Accumulator {
  readonly files: Set<string>
  readonly paths: PathMapping[]
  readonly customConditions: string[]
}

const referenceConfigOf = (fromDirectory: string, path: string): string => {
  const direct = resolve(fromDirectory, path)
  if (isFile(direct)) return direct
  if (isFile(`${direct}.json`)) return `${direct}.json`
  return join(direct, 'tsconfig.json')
}

const collectOne = (
  tscPath: string,
  configPath: string,
  seen: Set<string>,
  out: Accumulator,
): { readonly ok: true } | { readonly ok: false; readonly message: string } => {
  const absolute = resolve(configPath)
  if (seen.has(absolute)) return { ok: true }
  seen.add(absolute)
  const read = readShowConfig(tscPath, absolute)
  if (!read.ok) return read
  const directory = dirname(absolute)
  const value = read.value
  for (const file of stringList(value['files'])) {
    const absoluteFile = resolve(directory, file)
    if (isTypeScriptFile(absoluteFile)) out.files.add(absoluteFile)
  }
  const compilerOptions = isRecord(value['compilerOptions']) ? value['compilerOptions'] : {}
  for (const condition of stringList(compilerOptions['customConditions'])) {
    if (!out.customConditions.includes(condition)) out.customConditions.push(condition)
  }
  const baseUrl = stringOf(compilerOptions['baseUrl'])
  const base = baseUrl === undefined ? directory : resolve(directory, baseUrl)
  const paths = compilerOptions['paths']
  if (isRecord(paths)) {
    for (const [pattern, rawTargets] of Object.entries(paths)) {
      const target = stringList(rawTargets)[0]
      if (target === undefined) continue
      out.paths.push({ pattern, target: resolve(base, target) })
    }
  }
  const references = value['references']
  if (Array.isArray(references)) {
    for (const reference of references) {
      if (!isRecord(reference)) continue
      const path = stringOf(reference['path'])
      if (path === undefined) continue
      const nested = collectOne(tscPath, referenceConfigOf(directory, path), seen, out)
      if (!nested.ok) return nested
    }
  }
  return { ok: true }
}

export const loadProjectConfig = (rootDirInput: string, tsconfigInput: string): ProjectConfigResult => {
  const rootDir = resolve(rootDirInput)
  const tsconfigPath = resolve(tsconfigInput)
  const tscPath = tscOf(rootDir)
  if (tscPath === undefined) {
    return {
      ok: false,
      message: `cannot find tsc for ${rootDir}: no node_modules/.bin/tsc in its directory or parents`,
    }
  }
  const out: Accumulator = { files: new Set(), paths: [], customConditions: [] }
  const collected = collectOne(tscPath, tsconfigPath, new Set(), out)
  if (!collected.ok) return { ok: false, message: collected.message }
  const byPattern = new Map<string, PathMapping>()
  for (const mapping of out.paths) if (!byPattern.has(mapping.pattern)) byPattern.set(mapping.pattern, mapping)
  const prefixLength = (pattern: string): number => {
    const star = pattern.indexOf('*')
    return star < 0 ? pattern.length : star
  }
  const paths = [...byPattern.values()].sort((left, right) =>
    prefixLength(right.pattern) - prefixLength(left.pattern) || left.pattern.localeCompare(right.pattern)
  )
  const insideRoot = (file: string): boolean => {
    const rel = relative(rootDir, file)
    return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)
  }
  return {
    ok: true,
    config: {
      tsconfigPath,
      rootDir,
      files: [...out.files].filter(insideRoot).sort(),
      paths,
      customConditions: out.customConditions,
    },
  }
}

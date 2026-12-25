import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { type Expression, parseSync } from 'oxc-parser'
import { isRecord, propertyKeyNameOf, staticStringValue, unwrapExpression } from './ast.js'
import { isFile } from './is-file.js'

export interface PathMapping {
  readonly pattern: string
  readonly targets: readonly string[]
}

export interface ResolutionOptions {
  readonly paths: readonly PathMapping[]
  readonly baseUrl: string | undefined
  readonly customConditions: readonly string[]
}

/** The source files that one set of resolution options reads. */
export interface ProjectProgram extends ResolutionOptions {
  readonly files: readonly string[]
}

export interface ProjectConfig {
  readonly tsconfigPath: string
  readonly rootDir: string
  readonly files: readonly string[]
  readonly programs: readonly ProjectProgram[]
}

export type ProjectConfigResult =
  | { readonly ok: true; readonly config: ProjectConfig }
  | { readonly ok: false; readonly message: string }

const stringOf = (value: unknown): string | undefined => typeof value === 'string' ? value : undefined

const stringList = (value: unknown): readonly string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []

const TS_EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts'] as const

const isTypeScriptFile = (path: string): boolean => TS_EXTENSIONS.some((extension) => path.endsWith(extension))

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

const propertyOf = (node: Expression | undefined, name: string): Expression | undefined => {
  if (node?.type !== 'ObjectExpression') return undefined
  for (const property of node.properties) {
    if (property.type === 'Property' && propertyKeyNameOf(property.key, property.computed) === name) {
      return unwrapExpression(property.value)
    }
  }
  return undefined
}

/** The config object of a tsconfig file. JSON with comments and trailing commas is an expression. */
const configLiteralOf = (configPath: string): Expression | undefined => {
  let text: string
  try {
    text = readFileSync(configPath, 'utf8')
  } catch {
    return undefined
  }
  const statement = parseSync('tsconfig.js', `(${text.replace(/^\uFEFF/, '')}\n)`).program.body[0]
  return statement?.type === 'ExpressionStatement' ? unwrapExpression(statement.expression) : undefined
}

const extendedConfigOf = (configPath: string, specifier: string): string | undefined => {
  if (specifier.startsWith('.') || isAbsolute(specifier)) {
    const direct = resolve(dirname(configPath), specifier)
    return [direct, `${direct}.json`].find(isFile)
  }
  const require = createRequire(configPath)
  for (const candidate of [specifier, `${specifier}/tsconfig.json`]) {
    try {
      const found = require.resolve(candidate)
      if (found.endsWith('.json')) return found
    } catch {
      continue
    }
  }
  return undefined
}

// `--showConfig` prints an inherited `paths` as written, and tsc reads it from the directory of the
// config that declares it: this one, else the last `extends` entry that has one.
const pathsDirectoryOf = (configPath: string, seen: Set<string>): string | undefined => {
  if (seen.has(configPath)) return undefined
  seen.add(configPath)
  const config = configLiteralOf(configPath)
  if (propertyOf(propertyOf(config, 'compilerOptions'), 'paths') !== undefined) return dirname(configPath)
  const parents = propertyOf(config, 'extends')
  const specifiers = parents?.type === 'ArrayExpression' ? parents.elements : [parents]
  for (const specifier of specifiers.toReversed()) {
    const value = specifier?.type === 'SpreadElement' ? null : staticStringValue(specifier)
    const parent = value === null ? undefined : extendedConfigOf(configPath, value)
    const found = parent === undefined ? undefined : pathsDirectoryOf(parent, seen)
    if (found !== undefined) return found
  }
  return undefined
}

interface Accumulator {
  readonly files: Set<string>
  /** Configs that resolve alike share one program, so their files are read once. */
  readonly programs: Map<string, ResolutionOptions & { readonly files: Set<string> }>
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
  const files = stringList(value['files']).map((file) => resolve(directory, file)).filter(isTypeScriptFile)
  const compilerOptions = isRecord(value['compilerOptions']) ? value['compilerOptions'] : {}
  const rawBaseUrl = stringOf(compilerOptions['baseUrl'])
  const baseUrl = rawBaseUrl === undefined ? undefined : resolve(directory, rawBaseUrl)
  const rawPaths = isRecord(compilerOptions['paths']) ? Object.entries(compilerOptions['paths']) : []
  const base = baseUrl ?? (rawPaths.length === 0 ? directory : pathsDirectoryOf(absolute, new Set()))
  if (base === undefined) {
    return { ok: false, message: `cannot find the config that declares compilerOptions.paths for ${absolute}` }
  }
  if (files.length > 0) {
    const options: ResolutionOptions = {
      paths: rawPaths.map(([pattern, targets]) => ({
        pattern,
        targets: stringList(targets).map((target) => resolve(base, target)),
      })),
      baseUrl,
      customConditions: stringList(compilerOptions['customConditions']),
    }
    const key = JSON.stringify(options)
    const program = out.programs.get(key) ?? { ...options, files: new Set<string>() }
    out.programs.set(key, program)
    for (const file of files) {
      program.files.add(file)
      out.files.add(file)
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
  const out: Accumulator = { files: new Set(), programs: new Map() }
  const collected = collectOne(tscPath, tsconfigPath, new Set(), out)
  if (!collected.ok) return { ok: false, message: collected.message }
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
      programs: [...out.programs.values()].map((program) => ({
        ...program,
        files: [...program.files].filter(insideRoot).sort(),
      })),
    },
  }
}

// The one `paths` pattern tsc uses for a specifier: an exact one, else the longest prefix. When none of
// its targets exists tsc does not try another pattern.
export const patternMatchOf = (paths: readonly PathMapping[], specifier: string) => {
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

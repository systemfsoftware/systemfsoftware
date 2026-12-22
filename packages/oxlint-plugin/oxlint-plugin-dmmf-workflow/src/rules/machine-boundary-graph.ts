import { dirname, resolve } from 'node:path'

export type ReadModule = (filename: string) => string | undefined

export interface ModuleGraph {
  readonly controlsMachine: (from: string, source: string) => boolean
  readonly unresolvedDynamicImport: (from: string, source: string) => boolean
  readonly importedIo: (from: string, source: string, importedName: string) => string | undefined
  readonly importedFusedRead: (from: string, source: string, importedName: string) => boolean
}

interface Module {
  readonly filename: string
  readonly text: string
  readonly code: string
}

interface ImportedBinding {
  readonly source: string
  readonly imported: string
  readonly typeOnly: boolean
}

interface ModuleReference {
  readonly source: string | undefined
  readonly dynamic: boolean
}

const MAX_DEPTH = 32
const MACHINE_SOURCE = '@systemfsoftware/effect-machine'
const IO_PATTERN =
  /(?:^|[^\w$.])(Date\s*\.\s*now|Date\s*\(|new\s+Date|Math\s*\.\s*random|performance\s*\.\s*now|process\s*\.|console\s*\.|setTimeout|setInterval|setImmediate|fetch\s*\(|crypto\s*\.|Deno\s*\.|Bun\s*\.|XMLHttpRequest|WebSocket|require\s*\(|import\s*\()/
const FUSED_PATTERN = /(?:\.\s*(?:decide|parse|stringify|decode\w*)|Transition\s*\.\s*to)\s*\(/
const MODULE_REFERENCE = /(?:\bimport\b|\bexport\b)[\s\S]*?\bfrom\s*['"]([^'"]+)['"]/g

const isRelative = (source: string): boolean => source.startsWith('./') || source.startsWith('../')
const isOwnedPackage = (source: string): boolean => source.startsWith('@systemfsoftware/')
const isTraceable = (source: string): boolean => isRelative(source) || isOwnedPackage(source)
const escapeName = (name: string): string => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const recordOf = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const packageSource = (manifestText: string): string | undefined => {
  const parsed: unknown = JSON.parse(manifestText)
  if (!recordOf(parsed) || !recordOf(parsed['exports'])) return undefined
  const root = parsed['exports']['.']
  if (recordOf(root) && typeof root['@systemfsoftware/source'] === 'string') return root['@systemfsoftware/source']
  return typeof root === 'string' ? root : undefined
}

const moduleReferences = (module: Module): readonly ModuleReference[] => {
  const references: ModuleReference[] = []
  for (const match of module.text.matchAll(MODULE_REFERENCE)) {
    references.push({ source: match[1] ?? '', dynamic: false })
  }
  const dynamic = /\bimport\s*\(\s*(?:['"]([^'"]+)['"])?/g
  for (const match of module.text.matchAll(dynamic)) {
    references.push({ source: match[1], dynamic: true })
  }
  return references
}

const maskSource = (text: string): string => {
  const chars = text.split('')
  let state: 'code' | 'line' | 'block' | 'single' | 'double' | 'template' = 'code'
  let escaped = false
  for (let index = 0; index < chars.length; index += 1) {
    const char = chars[index] ?? ''
    const next = chars[index + 1] ?? ''
    if (state === 'code') {
      if (char === '/' && next === '/') {
        state = 'line'
        chars[index] = ' '
      } else if (char === '/' && next === '*') {
        state = 'block'
        chars[index] = ' '
      } else if (char === "'") state = 'single'
      else if (char === '"') state = 'double'
      else if (char === '`') state = 'template'
      continue
    }
    if (state === 'line') {
      if (char === '\n') state = 'code'
      else chars[index] = ' '
      continue
    }
    if (state === 'block') {
      if (char === '*' && next === '/') {
        chars[index] = ' '
        chars[index + 1] = ' '
        index += 1
        state = 'code'
      } else if (char !== '\n') chars[index] = ' '
      continue
    }
    if (escaped) {
      escaped = false
      if (char !== '\n') chars[index] = ' '
      continue
    }
    if (char === '\\') {
      escaped = true
      chars[index] = ' '
      continue
    }
    const done = (state === 'single' && char === "'") || (state === 'double' && char === '"') ||
      (state === 'template' && char === '`')
    if (done) state = 'code'
    else if (char !== '\n') chars[index] = ' '
  }
  return chars.join('')
}

const moduleCandidates = (from: string, source: string): readonly string[] => {
  const base = resolve(dirname(from), source)
  const withoutJs = base.replace(/\.[cm]?js$/, '')
  return [
    base,
    `${withoutJs}.ts`,
    `${withoutJs}.tsx`,
    `${base}.ts`,
    `${base}.tsx`,
    resolve(base, 'index.ts'),
    resolve(base, 'index.tsx'),
  ]
}

const importedBindings = (module: Module): Map<string, ImportedBinding> => {
  const bindings = new Map<string, ImportedBinding>()
  const pattern = /import\s+([\s\S]*?)\s+from\s*['"]([^'"]+)['"]/g
  for (const match of module.text.matchAll(pattern)) {
    const clause = match[1] ?? ''
    const source = match[2] ?? ''
    const named = /\{([\s\S]*?)\}/.exec(clause)?.[1]
    if (named !== undefined) {
      for (const entry of named.split(',')) {
        const parts = entry.trim().split(/\s+as\s+/)
        const imported = parts[0]?.trim()
        const local = parts[1]?.trim() ?? imported
        if (imported !== undefined && local !== undefined && imported !== '') {
          bindings.set(local, { source, imported, typeOnly: /^import\s+type\b/.test(match[0]) })
        }
      }
    }
    const namespace = /\*\s+as\s+([\w$]+)/.exec(clause)?.[1]
    if (namespace !== undefined) {
      bindings.set(namespace, { source, imported: '*', typeOnly: /^import\s+type\b/.test(match[0]) })
    }
  }
  return bindings
}

const matchingBrace = (code: string, open: number): number => {
  let depth = 0
  for (let index = open; index < code.length; index += 1) {
    if (code[index] === '{') depth += 1
    if (code[index] === '}') depth -= 1
    if (depth === 0) return index + 1
  }
  return code.length
}

const functionBody = (module: Module, name: string): string | undefined => {
  const functionDeclaration = new RegExp(`\\bfunction\\s+${escapeName(name)}\\b`).exec(module.code)
  if (functionDeclaration !== null) {
    const open = module.code.indexOf('{', functionDeclaration.index + functionDeclaration[0].length)
    return open < 0 ? undefined : module.code.slice(open + 1, matchingBrace(module.code, open))
  }
  const declaration = new RegExp(`\\b(?:const|let|var)\\s+${escapeName(name)}\\b[\\s\\S]*?=>`).exec(module.code)
  if (declaration === null) return undefined
  let bodyStart = declaration.index + declaration[0].length
  while (module.code[bodyStart] === ' ') bodyStart++
  if (module.code[bodyStart] !== '{') {
    const end = module.code.indexOf('\n', bodyStart)
    return module.code.slice(bodyStart, end < 0 ? module.code.length : end)
  }
  return module.code.slice(bodyStart + 1, matchingBrace(module.code, bodyStart))
}

const reexportTarget = (
  module: Module,
  exportedName: string,
): { readonly source: string; readonly imported: string } | undefined => {
  const named = new RegExp(
    `export\\s*\\{([^}]+)\\}\\s*from\\s*['"]([^'"]+)['"]`,
    'g',
  )
  for (const match of module.text.matchAll(named)) {
    for (const entry of (match[1] ?? '').split(',')) {
      const parts = entry.trim().split(/\s+as\s+/)
      const imported = parts[0]?.trim()
      const exported = parts[1]?.trim() ?? imported
      if (exported === exportedName && imported !== undefined) return { source: match[2] ?? '', imported }
    }
  }
  if (new RegExp(`export\\s+\\*\\s+from\\s*['"]([^'"]+)['"]`).test(module.text)) {
    const source = /export\s+\*\s+from\s*['"]([^'"]+)['"]/.exec(module.text)?.[1]
    if (source !== undefined) return { source, imported: exportedName }
  }
  return undefined
}

const localExportName = (module: Module, exportedName: string): string => {
  const pattern = /export\s*\{([^}]+)\}(?!\s*from)/g
  for (const match of module.text.matchAll(pattern)) {
    for (const entry of (match[1] ?? '').split(',')) {
      const parts = entry.trim().split(/\s+as\s+/)
      const local = parts[0]?.trim()
      const exported = parts[1]?.trim() ?? local
      if (exported === exportedName && local !== undefined) return local
    }
  }
  return exportedName
}

export const makeModuleGraph = (readModule: ReadModule): ModuleGraph => {
  const cache = new Map<string, Module | undefined>()
  const moduleAt = (filename: string): Module | undefined => {
    if (cache.has(filename)) return cache.get(filename)
    const text = readModule(filename)
    const module = text === undefined ? undefined : { filename, text, code: maskSource(text) }
    cache.set(filename, module)
    return module
  }
  const packageModule = (from: string, source: string): Module | undefined => {
    let directory = dirname(from)
    while (true) {
      const manifestPath = resolve(directory, 'node_modules', source, 'package.json')
      const manifest = readModule(manifestPath)
      if (manifest !== undefined) {
        const entry = packageSource(manifest)
        return entry === undefined ? undefined : moduleAt(resolve(dirname(manifestPath), entry))
      }
      const parent = dirname(directory)
      if (parent === directory) return undefined
      directory = parent
    }
  }
  const resolveModule = (from: string, source: string): Module | undefined => {
    if (isOwnedPackage(source)) return packageModule(from, source)
    if (!isRelative(source)) return undefined
    for (const candidate of moduleCandidates(from, source)) {
      const module = moduleAt(candidate)
      if (module !== undefined) return module
    }
    return undefined
  }

  const controlsMachine = (from: string, source: string): boolean => {
    const seen = new Set<string>()
    const visit = (module: Module | undefined, depth: number): boolean => {
      if (module === undefined || depth > MAX_DEPTH || seen.has(module.filename)) return false
      seen.add(module.filename)
      const machineNames = [...importedBindings(module)]
        .filter(([, binding]) =>
          !binding.typeOnly && binding.source === MACHINE_SOURCE && ['Machine', '*'].includes(binding.imported)
        )
        .map(([name]) => escapeName(name))
      if (
        machineNames.length > 0 &&
        new RegExp(`\\b(?:${machineNames.join('|')})\\s*\\.\\s*(?:define|wire|finalize)\\b`).test(module.code)
      ) return true
      for (const reference of moduleReferences(module)) {
        if (reference.source === undefined) continue
        if (visit(resolveModule(module.filename, reference.source), depth + 1)) return true
      }
      return false
    }
    return visit(resolveModule(from, source), 0)
  }

  const unresolvedDynamicImport = (from: string, source: string): boolean => {
    const seen = new Set<string>()
    const visit = (module: Module | undefined, depth: number): boolean => {
      if (module === undefined || depth > MAX_DEPTH || seen.has(module.filename)) return false
      seen.add(module.filename)
      for (const reference of moduleReferences(module)) {
        if (reference.dynamic && reference.source === undefined) return true
        if (reference.source === undefined) continue
        const resolved = resolveModule(module.filename, reference.source)
        if (reference.dynamic && resolved === undefined && isTraceable(reference.source)) return true
        if (visit(resolved, depth + 1)) return true
      }
      return false
    }
    return visit(resolveModule(from, source), 0)
  }

  const scanExport = (
    module: Module | undefined,
    exportedName: string,
    mode: 'io' | 'fused',
    seen: Set<string>,
    depth: number,
  ): string | undefined => {
    if (module === undefined || depth > MAX_DEPTH) return undefined
    const key = `${module.filename}:${exportedName}:${mode}`
    if (seen.has(key)) return undefined
    seen.add(key)
    const reexported = reexportTarget(module, exportedName)
    if (reexported !== undefined) {
      return scanExport(resolveModule(module.filename, reexported.source), reexported.imported, mode, seen, depth + 1)
    }
    const localName = localExportName(module, exportedName)
    const imported = importedBindings(module).get(localName)
    if (imported !== undefined) {
      return scanExport(
        resolveModule(module.filename, imported.source),
        imported.imported === '*' ? localName : imported.imported,
        mode,
        seen,
        depth + 1,
      )
    }
    const body = functionBody(module, localName)
    if (body === undefined) return undefined
    const direct = mode === 'io' ? IO_PATTERN.exec(body) : FUSED_PATTERN.exec(body)
    if (direct !== null) return direct[1] ?? direct[0]

    const imports = importedBindings(module)
    const calls = /([A-Za-z_$][\w$]*)(?:\s*\.\s*([A-Za-z_$][\w$]*))?\s*\(/g
    for (const call of body.matchAll(calls)) {
      const root = call[1] ?? ''
      const member = call[2]
      if (member === undefined) {
        const nestedBody = functionBody(module, root)
        if (nestedBody !== undefined) {
          const nestedModule = { ...module, code: `export const ${root} = () => {${nestedBody}}` }
          const nested = scanExport(nestedModule, root, mode, seen, depth + 1)
          if (nested !== undefined) return nested
        }
      }
      const binding = imports.get(root)
      if (binding === undefined) continue
      const importedName = member ?? (binding.imported === '*' ? root : binding.imported)
      const nested = scanExport(resolveModule(module.filename, binding.source), importedName, mode, seen, depth + 1)
      if (nested !== undefined) return nested
    }
    return undefined
  }

  return {
    controlsMachine,
    unresolvedDynamicImport,
    importedIo: (from, source, importedName) =>
      scanExport(resolveModule(from, source), importedName, 'io', new Set<string>(), 0),
    importedFusedRead: (from, source, importedName) =>
      scanExport(resolveModule(from, source), importedName, 'fused', new Set<string>(), 0) !== undefined,
  }
}

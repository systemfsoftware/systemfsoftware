import type { Node, TSTypeName } from 'oxc-parser'
import type { ModuleModel } from './model.js'
import type { Origin } from './origin.js'
import type { Project } from './project.js'

const UNKNOWN: Origin = { kind: 'unknown' }

interface TypeNameInput {
  readonly project: Project
  readonly model: ModuleModel
  readonly name: string
}

const originInModule = (
  project: Project,
  source: string,
  from: string,
  names: readonly string[],
  seen: ReadonlySet<string>,
): Origin => {
  const resolved = project.resolver.resolve(source, from)
  if (resolved.kind === 'library') {
    return { kind: 'library', packageName: resolved.packageName, subpath: resolved.subpath, path: names }
  }
  const [name, ...rest] = names
  if (resolved.kind !== 'workspace' || name === undefined || rest.length > 0) return UNKNOWN
  const loaded = project.loadModel(resolved.file)
  return loaded.ok ? exportedTypeOrigin({ project, model: loaded.model, name }, seen) : UNKNOWN
}

const exportedTypeOrigin = (input: TypeNameInput, seen: ReadonlySet<string>): Origin => {
  const { project, model, name } = input
  const key = `${model.file}#${name}`
  if (seen.has(key)) return UNKNOWN
  const next = new Set(seen).add(key)
  for (const entry of model.exports) {
    if (entry.kind === 'star' || entry.exportedName !== name) continue
    if (entry.kind === 'local') return namedTypeOrigin({ project, model, name: entry.localName }, [], next)
    return entry.kind === 'reexport'
      ? originInModule(project, entry.source, model.file, [entry.importedName], next)
      : UNKNOWN
  }
  for (const entry of model.exports) {
    if (entry.kind !== 'star') continue
    const origin = originInModule(project, entry.source, model.file, [name], next)
    if (origin.kind === 'declaration') return origin
  }
  return UNKNOWN
}

const namedTypeOrigin = (input: TypeNameInput, members: readonly string[], seen: ReadonlySet<string>): Origin => {
  const { project, model, name } = input
  const declarations = model.topDeclarations.filter((declaration) => declaration.name === name)
  const declared = declarations.find(({ kind }) => kind === 'type' || kind === 'interface' || kind === 'class')
  if (declared !== undefined && members.length === 0) {
    return { kind: 'declaration', file: model.file, name, declaration: declared.declarationNode, path: [] }
  }
  const imported = model.imports.find((candidate) => candidate.localName === name)
  if (imported === undefined) return declarations.length === 0 ? { kind: 'missing' } : UNKNOWN
  const names = imported.importedName === null ? members : [imported.importedName, ...members]
  return originInModule(project, imported.source, model.file, names, seen)
}

const nameParts = (name: TSTypeName | Node): readonly string[] | null => {
  if (name.type === 'Identifier') return [name.name]
  if (name.type !== 'TSQualifiedName') return null
  const left = nameParts(name.left)
  return left === null ? null : [...left, name.right.name]
}

/** Where a type name leads; `missing` is a name the module neither declares nor imports, such as `ReadonlyArray`. */
export const originOfTypeName = (project: Project, model: ModuleModel, typeName: TSTypeName): Origin => {
  const [name, ...members] = nameParts(typeName) ?? []
  return name === undefined ? UNKNOWN : namedTypeOrigin({ project, model, name }, members, new Set())
}

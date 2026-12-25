import type { CallExpression, Node } from 'oxc-parser'
import { unwrapExpression } from '../ast.js'
import type { ModuleModel } from '../model.js'
import type { Origin } from '../origin.js'
import type { Project } from '../project.js'
import { DECISION_MAKE_PATHS, EFFECT_MACHINE, isExpressionNode, originMatches } from './decision-syntax.js'

export const isDecisionConstructorCall = (model: ModuleModel, call: CallExpression): boolean =>
  originMatches(model.originOfExpression(call.callee), EFFECT_MACHINE, DECISION_MAKE_PATHS)

export const makeDecisionDeclarationChecker = (project: Project): (file: string, declaration: Node) => boolean => {
  const cache = new Map<string, boolean>()
  return (file, declaration) => {
    const value = declaration.type === 'VariableDeclarator'
      ? declaration.init
      : isExpressionNode(declaration)
      ? declaration
      : null
    if (value === null) return false
    const init = unwrapExpression(value)
    const key = `${file}#${String(init.start)}`
    const cached = cache.get(key)
    if (cached !== undefined) return cached
    cache.set(key, false)
    const loaded = project.loadModel(file)
    if (!loaded.ok) return false
    const found = init.type === 'CallExpression' && isDecisionConstructorCall(loaded.model, init)
    cache.set(key, found)
    return found
  }
}

export const decisionNameOf = (origin: Origin): string => origin.kind === 'declaration' ? origin.name : 'decision'

export const isDecisionValueOrigin = (
  origin: Origin,
  isDecisionDeclaration: (file: string, declaration: Node) => boolean,
): boolean =>
  origin.kind === 'declaration' && origin.path.length === 0 &&
  isDecisionDeclaration(origin.file, origin.declaration)

export const makeNamespaceDecisionChecker = (
  project: Project,
  isDecisionDeclaration: (file: string, declaration: Node) => boolean,
): (file: string) => boolean => {
  const cache = new Map<string, boolean>()
  const holds = (file: string, seen: ReadonlySet<string>): boolean => {
    const cached = cache.get(file)
    if (cached !== undefined) return cached
    if (seen.has(file)) return false
    const loaded = project.loadModel(file)
    if (!loaded.ok) return false
    const model = loaded.model
    const next = new Set(seen).add(file)
    let found = false
    for (const entry of model.exports) {
      if (entry.kind === 'star' || entry.kind === 'namespace') {
        const resolved = project.resolver.resolve(entry.source, model.file)
        if (resolved.kind === 'workspace' && holds(resolved.file, next)) {
          found = true
          break
        }
        continue
      }
      const origin = model.resolveExportOrigin(entry.exportedName)
      if (isDecisionValueOrigin(origin, isDecisionDeclaration)) {
        found = true
        break
      }
      if (origin.kind === 'module-namespace' && holds(origin.file, next)) {
        found = true
        break
      }
    }
    cache.set(file, found)
    return found
  }
  return (file) => holds(file, new Set())
}

export const originOfImportedName = (
  project: Project,
  model: ModuleModel,
  source: string,
  importedName: string,
): Origin => {
  const resolved = project.resolver.resolve(source, model.file)
  if (resolved.kind === 'library') {
    return { kind: 'library', packageName: resolved.packageName, subpath: resolved.subpath, path: [importedName] }
  }
  if (resolved.kind === 'external') return { kind: 'external', packageName: resolved.packageName }
  if (resolved.kind === 'unresolved') {
    return { kind: 'unresolved', specifier: source, detail: resolved.reason }
  }
  const loaded = project.loadModel(resolved.file)
  if (!loaded.ok) return { kind: 'opaque', detail: loaded.message }
  const origin = loaded.model.resolveExportOrigin(importedName)
  if (origin.kind === 'missing') return { kind: 'opaque', detail: `module ${source} has no export ${importedName}` }
  if (origin.kind === 'unresolved') return { kind: 'opaque', detail: `hop from ${source}: ${origin.detail}` }
  return origin
}

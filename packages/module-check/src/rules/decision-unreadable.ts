import type { Node, VariableDeclarator } from 'oxc-parser'
import type { ExportEntry, ImportBinding, ModuleModel, Origin } from '../model.js'
import type { Project } from '../project.js'
import type { RuleId } from '../types.js'
import type { DecisionUseContext } from './decision-context.js'
import { originOfImportedName } from './decision-origins.js'
import {
  directHopFix,
  EFFECT_MACHINE,
  isExpressionNode,
  isExternalUnresolved,
  opaqueDetail,
  patternEntriesOf,
} from './decision-syntax.js'

type Report = (node: Node, rule: RuleId, found: string, fix: string) => void

const isUnreadableOrigin = (origin: Origin): boolean =>
  origin.kind === 'opaque' || (origin.kind === 'unresolved' && !isExternalUnresolved(origin))

const unreadableWorkspaceSource = (project: Project, model: ModuleModel, source: string): string | null => {
  const resolved = project.resolver.resolve(source, model.file)
  if (resolved.kind === 'unresolved') {
    const origin: Origin = { kind: 'unresolved', specifier: source, detail: resolved.reason }
    return isExternalUnresolved(origin) ? null : resolved.reason
  }
  if (resolved.kind !== 'workspace') return null
  const loaded = project.loadModel(resolved.file)
  return loaded.ok ? null : loaded.message
}

const typeOnlyImportNodes = (model: ModuleModel): ReadonlySet<Node> => {
  const typeOnly = new Set<Node>()
  for (const statement of model.program.body) {
    if (statement.type !== 'ImportDeclaration') continue
    for (const specifier of statement.specifiers) {
      if (
        statement.importKind === 'type' ||
        (specifier.type === 'ImportSpecifier' && specifier.importKind === 'type')
      ) {
        typeOnly.add(specifier)
      }
    }
  }
  return typeOnly
}

const importLabel = (binding: ImportBinding): string => {
  if (binding.importKind === 'namespace') return `namespace import \`${binding.localName}\``
  if (binding.importKind === 'default') return `default import \`${binding.localName}\``
  return binding.importedName === binding.localName
    ? `imported name \`${binding.localName}\``
    : `imported name \`${binding.importedName}\` (local \`${binding.localName}\`)`
}

const checkImports = (project: Project, model: ModuleModel, report: Report): void => {
  const typeOnly = typeOnlyImportNodes(model)
  for (const binding of model.imports) {
    if (typeOnly.has(binding.node)) continue
    if (binding.importKind === 'namespace') {
      const detail = unreadableWorkspaceSource(project, model, binding.source)
      if (detail === null) continue
      report(
        binding.node,
        'opaque-hop',
        `cannot tell whether ${importLabel(binding)} from \`${binding.source}\` is a decision: ${detail}`,
        directHopFix,
      )
      continue
    }
    const origin = originOfImportedName(project, model, binding.source, binding.importedName ?? 'default')
    if (!isUnreadableOrigin(origin)) continue
    report(
      binding.node,
      'opaque-hop',
      `cannot tell whether ${importLabel(binding)} from \`${binding.source}\` is a decision: ${opaqueDetail(origin)}`,
      directHopFix,
    )
  }
}

const isTypeOnlyReexport = (entry: ExportEntry): boolean =>
  entry.node.type === 'ExportSpecifier' && entry.node.exportKind === 'type'

const checkReexports = (project: Project, model: ModuleModel, report: Report): void => {
  for (const entry of model.exports) {
    if (entry.kind === 'local') continue
    if (entry.kind === 'reexport') {
      if (isTypeOnlyReexport(entry)) continue
      const origin = originOfImportedName(project, model, entry.source, entry.importedName)
      if (!isUnreadableOrigin(origin)) continue
      report(
        entry.node,
        'opaque-hop',
        `cannot tell whether re-exported name \`${entry.importedName}\` from \`${entry.source}\` is a decision: ${
          opaqueDetail(origin)
        }`,
        directHopFix,
      )
      continue
    }
    if (entry.kind === 'namespace') {
      const detail = unreadableWorkspaceSource(project, model, entry.source)
      if (detail === null) continue
      report(
        entry.node,
        'opaque-hop',
        `cannot tell whether namespace re-export \`${entry.exportedName}\` from \`${entry.source}\` is a decision: ${detail}`,
        directHopFix,
      )
      continue
    }
    const detail = unreadableWorkspaceSource(project, model, entry.source)
    if (detail === null) continue
    report(
      entry.node,
      'opaque-hop',
      `cannot tell whether re-export from \`${entry.source}\` is a decision: ${detail}`,
      directHopFix,
    )
  }
}

const moduleNamespaceCanHoldDecision = (
  context: DecisionUseContext,
  file: string,
  path: ReadonlySet<string> = new Set(),
): boolean => {
  if (context.namespaceHoldsDecision(file)) return true
  if (path.has(file)) return true
  const loaded = context.project.loadModel(file)
  if (!loaded.ok) return true
  const model = loaded.model
  const next = new Set(path).add(file)
  for (const entry of model.exports) {
    if (entry.kind === 'star') {
      if (unreadableWorkspaceSource(context.project, model, entry.source) !== null) return true
      const resolved = context.project.resolver.resolve(entry.source, model.file)
      if (resolved.kind === 'workspace' && moduleNamespaceCanHoldDecision(context, resolved.file, next)) return true
      continue
    }
    if (isUnreadableOrigin(model.resolveExportOrigin(entry.exportedName))) return true
  }
  return false
}

const restBaseCanHoldDecision = (context: DecisionUseContext, base: Origin): boolean => {
  if (base.kind === 'declaration') return context.isDecisionBase(base)
  if (base.kind === 'library') return base.packageName === EFFECT_MACHINE
  if (base.kind === 'module-namespace') return moduleNamespaceCanHoldDecision(context, base.file)
  if (base.kind === 'opaque') return true
  return base.kind === 'unresolved' && !isExternalUnresolved(base)
}

const restPatternsOf = (pattern: Node, out: Node[]): void => {
  if (pattern.type === 'AssignmentPattern') {
    restPatternsOf(pattern.left, out)
    return
  }
  if (pattern.type === 'TSParameterProperty') {
    restPatternsOf(pattern.parameter, out)
    return
  }
  if (pattern.type === 'RestElement') {
    out.push(pattern)
    return
  }
  if (pattern.type === 'ObjectPattern') {
    for (const property of pattern.properties) {
      if (property.type === 'Property') restPatternsOf(property.value, out)
      else restPatternsOf(property, out)
    }
    return
  }
  if (pattern.type === 'ArrayPattern') {
    for (const element of pattern.elements) if (element !== null) restPatternsOf(element, out)
  }
}

const checkRestDeclaration = (
  context: DecisionUseContext,
  declarator: VariableDeclarator,
  report: Report,
): void => {
  if (declarator.init === null) return
  const base = context.model.originOfExpression(declarator.init)
  if (!restBaseCanHoldDecision(context, base)) return
  const patterns: Node[] = []
  restPatternsOf(declarator.id, patterns)
  for (const pattern of patterns) {
    const node = pattern.type === 'RestElement' ? pattern.argument : pattern
    const name = node.type === 'Identifier' ? `\`${node.name}\`` : 'this binding'
    report(
      node,
      'opaque-hop',
      `cannot tell whether rest binding ${name} holds a decision: rest destructuring keeps ${name} unreadable`,
      'destructure the decision by its own name, or use the decision directly',
    )
  }
}

const checkAliasCycleDeclaration = (
  context: DecisionUseContext,
  declarator: VariableDeclarator,
  report: Report,
): void => {
  for (const entry of patternEntriesOf(declarator.id)) {
    if (entry.rest || !isExpressionNode(entry.node) || entry.node.type !== 'Identifier') continue
    const origin = context.model.originOfExpression(entry.node)
    if (origin.kind !== 'opaque' || !origin.detail.startsWith('alias cycle')) continue
    report(
      entry.node,
      'opaque-hop',
      `cannot tell whether local name \`${entry.node.name}\` is a decision: ${origin.detail}`,
      'remove the alias cycle so the value can be followed',
    )
  }
}

export const checkUnreadableDeclarator = (
  context: DecisionUseContext,
  declarator: VariableDeclarator,
  report: Report,
): void => {
  checkRestDeclaration(context, declarator, report)
  checkAliasCycleDeclaration(context, declarator, report)
}

export const checkUnreadableHops = (project: Project, model: ModuleModel, report: Report): void => {
  checkImports(project, model, report)
  checkReexports(project, model, report)
}

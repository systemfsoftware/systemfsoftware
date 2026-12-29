import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { Effect, Schema as S } from 'effect'

import {
  cryptoSubtleVerdict,
  getBuiltinModuleVerdict,
  importVerdict,
  isFixtureFile,
  isPlatformFile,
  meta,
  Options,
  requireVerdict,
} from './no-direct-node.config.js'
import type { Verdict } from './no-direct-node.config.js'

export type MessageIds = 'directNode'

/** The scope-lookup closure (`context.sourceCode.getScope`). */
type GetScope = (node: ESTree.Node) => unknown

type IdentifierNode = ESTree.Node & { readonly type: 'Identifier'; readonly name: string }

interface ScopeReference {
  readonly identifier: ESTree.Node
  readonly resolved: VariableLike | null
}

interface DefinitionLike {
  readonly node: ESTree.Node
}

interface VariableLike {
  readonly defs: readonly DefinitionLike[]
}

interface ScopeLike {
  readonly upper: ScopeLike | null
  readonly references: readonly ScopeReference[]
}

type NodeReference =
  | { readonly kind: 'process' }
  | { readonly kind: 'global' }
  | { readonly kind: 'crypto' }
  | { readonly kind: 'require' }
  | { readonly kind: 'getBuiltinModule' }

const MAX_ALIAS_HOPS = 8

const isScopeLike = (value: unknown): value is ScopeLike =>
  typeof value === 'object' && value !== null && 'references' in value && 'upper' in value

const isIdentifierNode = (node: ESTree.Node): node is IdentifierNode => node.type === 'Identifier'

const decodeOptions = (input: unknown): S.Schema.Type<typeof Options> =>
  Effect.runSync(Effect.orDie(S.decodeUnknownEffect(Options)(input)))

const staticStringOf = (node: ESTree.Node): string | null => {
  if (node.type === 'Literal') return typeof node.value === 'string' ? node.value : null
  if (node.type !== 'TemplateLiteral' || node.expressions.length > 0) return null
  const first = node.quasis[0]
  if (first === undefined) return null
  const cooked = first.value.cooked
  return typeof cooked === 'string' ? cooked : null
}

const memberKeyOf = (member: ESTree.MemberExpression): string | null => {
  if (member.computed === true) return staticStringOf(member.property)
  return member.property.type === 'Identifier' ? member.property.name : null
}

const hasNoDeclaration = (variable: VariableLike): boolean => variable.defs.length === 0

const isGlobalReference = (identifier: IdentifierNode, getScope: GetScope): boolean => {
  const scopeValue: unknown = getScope(identifier)
  if (!isScopeLike(scopeValue)) return true
  for (let scope: ScopeLike | null = scopeValue; scope !== null; scope = scope.upper) {
    const found = scope.references.find((reference) => reference.identifier === identifier)
    if (found !== undefined) {
      return found.resolved === null || hasNoDeclaration(found.resolved)
    }
  }
  return true
}

const variableOfReference = (identifier: IdentifierNode, getScope: GetScope): VariableLike | null => {
  const scopeValue: unknown = getScope(identifier)
  if (!isScopeLike(scopeValue)) return null
  for (let scope: ScopeLike | null = scopeValue; scope !== null; scope = scope.upper) {
    const found = scope.references.find((reference) => reference.identifier === identifier)
    if (found !== undefined) return found.resolved
  }
  return null
}

const projectReference = (base: NodeReference | null, key: string): NodeReference | null => {
  if (base === null) return null
  if (base.kind === 'global' && key === 'process') return { kind: 'process' }
  if (base.kind === 'global' && key === 'crypto') return { kind: 'crypto' }
  if (base.kind === 'process' && key === 'getBuiltinModule') return { kind: 'getBuiltinModule' }
  return null
}

const propertyKeyOf = (property: { readonly computed: boolean; readonly key: ESTree.Node }): string | null => {
  if (property.computed === true) return staticStringOf(property.key)
  if (property.key.type === 'Identifier') return property.key.name
  return staticStringOf(property.key)
}

const bindingPathInPattern = (pattern: ESTree.Node, name: string): readonly string[] | null => {
  if (pattern.type === 'Identifier') return pattern.name === name ? [] : null
  if (pattern.type === 'AssignmentPattern') return bindingPathInPattern(pattern.left, name)
  if (pattern.type !== 'ObjectPattern') return null
  for (const property of pattern.properties) {
    if (property.type !== 'Property') continue
    const key = propertyKeyOf(property)
    if (key === null) continue
    const nested = bindingPathInPattern(property.value, name)
    if (nested !== null) return [key, ...nested]
  }
  return null
}

const resolveVariable = (
  variable: VariableLike,
  name: string,
  getScope: GetScope,
  depth: number,
): NodeReference | null => {
  const definition = variable.defs.find((candidate) => candidate.node.type === 'VariableDeclarator')
  if (definition === undefined) return null
  const declarator = definition.node
  if (declarator.type !== 'VariableDeclarator') return null
  if (declarator.init === null) return null
  const path = bindingPathInPattern(declarator.id, name)
  if (path === null) return null
  let current = resolveNodeReference(declarator.init, getScope, depth)
  for (const key of path) {
    current = projectReference(current, key)
    if (current === null) return null
  }
  return current
}

const resolveIdentifier = (
  node: IdentifierNode,
  getScope: GetScope,
  depth: number,
): NodeReference | null => {
  if (node.name === 'process' && isGlobalReference(node, getScope)) return { kind: 'process' }
  if ((node.name === 'globalThis' || node.name === 'global') && isGlobalReference(node, getScope)) {
    return { kind: 'global' }
  }
  if (node.name === 'crypto' && isGlobalReference(node, getScope)) return { kind: 'crypto' }
  if (node.name === 'require' && isGlobalReference(node, getScope)) return { kind: 'require' }
  const variable = variableOfReference(node, getScope)
  if (variable === null) return null
  return resolveVariable(variable, node.name, getScope, depth + 1)
}

const resolveNodeReference = (
  node: ESTree.Node,
  getScope: GetScope,
  depth: number,
): NodeReference | null => {
  if (depth > MAX_ALIAS_HOPS) return null
  if (isIdentifierNode(node)) return resolveIdentifier(node, getScope, depth)
  if (node.type !== 'MemberExpression') return null
  const key = memberKeyOf(node)
  if (key === null) return null
  return projectReference(resolveNodeReference(node.object, getScope, depth + 1), key)
}

const importSpecifierMember = (node: ESTree.ImportDeclaration): string | null => {
  if (node.specifiers.length !== 1) return null
  const specifier = node.specifiers[0]
  if (specifier === undefined || specifier.type !== 'ImportSpecifier') return null
  if (specifier.imported.type === 'Identifier') return specifier.imported.name
  return staticStringOf(specifier.imported)
}

const exportSpecifierMember = (node: ESTree.ExportNamedDeclaration): string | null => {
  if (node.specifiers.length !== 1) return null
  const specifier = node.specifiers[0]
  if (specifier === undefined || specifier.type !== 'ExportSpecifier') return null
  if (specifier.local.type === 'Identifier') return specifier.local.name
  return staticStringOf(specifier.local)
}

export const noDirectNode = defineRule({
  meta,
  create(context: Context) {
    if (isFixtureFile(context.filename)) return {}
    const options = decodeOptions(context.options[0] ?? {})
    if (isPlatformFile(context.filename, options.platformFiles)) return {}
    const getScope: GetScope = context.sourceCode.getScope
    const sourceCode = context.sourceCode

    const report = (verdict: Verdict, node: ESTree.Node): void => {
      context.report({
        node,
        messageId: 'directNode',
        data: {
          name: verdict.name,
          expected: verdict.expected,
          actual: verdict.actual,
          fix: verdict.fix,
        },
      })
    }

    const reportImport = (
      node: ESTree.Node,
      source: ESTree.Node,
      form: 'static import' | 're-export' | 'dynamic import',
      member: string | null,
    ): void => {
      const specifier = staticStringOf(source)
      if (specifier === null) return
      const verdict = importVerdict(form, sourceCode.getText(source), specifier, member)
      if (verdict !== null) report(verdict, node)
    }

    const memberAtCall = (
      node: ESTree.CallExpression,
    ): { readonly member: string | null; readonly written: string } => {
      const callText = sourceCode.getText(node)
      const parent = node.parent ?? null
      if (parent !== null && parent.type === 'MemberExpression' && parent.object === node) {
        const member = memberKeyOf(parent)
        if (member !== null) return { member, written: sourceCode.getText(parent) }
      }
      if (
        parent !== null && parent.type === 'VariableDeclarator' && parent.init === node &&
        parent.id.type === 'ObjectPattern'
      ) {
        if (parent.id.properties.length === 1) {
          const property = parent.id.properties[0]
          if (property !== undefined && property.type === 'Property') {
            const member = propertyKeyOf(property)
            if (member !== null) return { member, written: callText }
          }
        }
      }
      return { member: null, written: callText }
    }

    const reportRequire = (node: ESTree.CallExpression): void => {
      const first = node.arguments[0]
      const specifier = first === undefined || first.type === 'SpreadElement' ? null : staticStringOf(first)
      const callText = sourceCode.getText(node)
      const { member, written } = memberAtCall(node)
      const verdict = requireVerdict(written, callText, specifier, member)
      if (verdict !== null) report(verdict, node)
    }

    const reportGetBuiltinModule = (node: ESTree.CallExpression): void => {
      const first = node.arguments[0]
      const specifier = first === undefined || first.type === 'SpreadElement' ? null : staticStringOf(first)
      const callText = sourceCode.getText(node)
      const { member, written } = memberAtCall(node)
      report(getBuiltinModuleVerdict(written, callText, specifier, member), node)
    }

    const isCryptoReference = (node: ESTree.Node): boolean => {
      const reference = resolveNodeReference(node, getScope, 0)
      return reference?.kind === 'crypto'
    }

    return {
      ImportDeclaration(node: ESTree.ImportDeclaration) {
        reportImport(node, node.source, 'static import', importSpecifierMember(node))
      },

      ExportNamedDeclaration(node: ESTree.ExportNamedDeclaration) {
        if (node.source !== null) reportImport(node, node.source, 're-export', exportSpecifierMember(node))
      },

      ExportAllDeclaration(node: ESTree.ExportAllDeclaration) {
        reportImport(node, node.source, 're-export', null)
      },

      ImportExpression(node: ESTree.ImportExpression) {
        reportImport(node, node.source, 'dynamic import', null)
      },

      CallExpression(node: ESTree.CallExpression) {
        const reference = resolveNodeReference(node.callee, getScope, 0)
        if (reference?.kind === 'require') reportRequire(node)
        if (reference?.kind === 'getBuiltinModule') reportGetBuiltinModule(node)
      },

      MemberExpression(node: ESTree.MemberExpression) {
        if (memberKeyOf(node) !== 'subtle') return
        if (!isCryptoReference(node.object)) return
        const written = sourceCode.getText(node)
        const parent = node.parent ?? null
        if (parent !== null && parent.type === 'MemberExpression' && parent.object === node) {
          const member = memberKeyOf(parent)
          if (member !== null) {
            report(cryptoSubtleVerdict(sourceCode.getText(parent), member), node)
            return
          }
        }
        report(cryptoSubtleVerdict(written, null), node)
      },
    }
  },
})

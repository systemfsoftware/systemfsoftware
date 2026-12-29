import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { Effect, Schema as S } from 'effect'

import {
  cryptoGlobalMemberVerdict,
  getBuiltinModuleVerdict,
  importVerdict,
  isPlatformFile,
  meta,
  Options,
  requireVerdict,
} from './no-direct-node.config.js'
import type { CryptoGlobalMember, Verdict } from './no-direct-node.config.js'
import {
  isBindingIdentifier,
  isGlobalReference,
  isIdentifierNode,
  variableHasUse,
  variableOfReference,
} from './scope.js'
import type { GetScope, IdentifierNode, VariableLike } from './scope.js'

export type MessageIds = 'directNode'

type NodeReference =
  | { readonly kind: 'process' }
  | { readonly kind: 'global' }
  | { readonly kind: 'crypto' }
  | { readonly kind: 'cryptoMember'; readonly member: CryptoGlobalMember }
  | { readonly kind: 'require' }
  | { readonly kind: 'getBuiltinModule' }

const MAX_ALIAS_HOPS = 8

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

const cryptoGlobalMemberOf = (key: string): CryptoGlobalMember | null =>
  key === 'subtle' || key === 'randomUUID' || key === 'getRandomValues' ? key : null

const projectReference = (base: NodeReference | null, key: string): NodeReference | null => {
  if (base === null) return null
  if (base.kind === 'global' && key === 'process') return { kind: 'process' }
  if (base.kind === 'global' && key === 'crypto') return { kind: 'crypto' }
  if (base.kind === 'crypto') {
    const member = cryptoGlobalMemberOf(key)
    if (member !== null) return { kind: 'cryptoMember', member }
  }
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
      Identifier(node: IdentifierNode) {
        const reference = resolveNodeReference(node, getScope, 0)
        if (reference?.kind !== 'cryptoMember') return
        const bindingVariable = variableOfReference(node, getScope)
        if (
          bindingVariable !== null &&
          isBindingIdentifier(node, bindingVariable) &&
          variableHasUse(node, bindingVariable)
        ) {
          return
        }
        const parent = node.parent ?? null
        if (
          reference.member === 'subtle' &&
          parent !== null &&
          parent.type === 'MemberExpression' &&
          parent.object === node
        ) {
          const member = memberKeyOf(parent)
          if (member !== null) {
            report(cryptoGlobalMemberVerdict(sourceCode.getText(parent), reference.member, member), parent)
            return
          }
        }
        report(cryptoGlobalMemberVerdict(sourceCode.getText(node), reference.member, null), node)
      },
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
        const key = memberKeyOf(node)
        if (key === null) return
        if (!isCryptoReference(node.object)) return
        const member = cryptoGlobalMemberOf(key)
        if (member === null) return
        const written = sourceCode.getText(node)
        if (member === 'subtle') {
          const parent = node.parent ?? null
          if (parent !== null && parent.type === 'MemberExpression' && parent.object === node) {
            const nested = memberKeyOf(parent)
            if (nested !== null) {
              report(cryptoGlobalMemberVerdict(sourceCode.getText(parent), member, nested), node)
              return
            }
          }
        }
        report(cryptoGlobalMemberVerdict(written, member, null), node)
      },
    }
  },
})

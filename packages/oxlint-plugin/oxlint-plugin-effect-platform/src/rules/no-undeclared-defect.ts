import { defineRule } from '@oxlint/plugins'
import type { ESTree } from '@oxlint/plugins'
import type { IdentifierNode } from './scope.js'

import {
  childNodesOf,
  isAstNode,
  isExemptErrorSource,
  isFunctionNode,
  isInSourceTest,
  originPathOf,
  returnExpressionsOf,
  unwrapExpression,
  variableOfBinding,
} from './error-propagation-origin.js'
import type { GetScope } from './error-propagation-origin.js'
import { DEFECT_EXPORTS, ERROR_LINE_QUESTION, metaNoUndeclaredDefect } from './error-propagation.config.js'

type FunctionNode = ESTree.ArrowFunctionExpression | ESTree.Function

const EFFECT_MODULES: ReadonlySet<string> = new Set([
  'Effect',
  'Stream',
  'Layer',
  'Channel',
  'Cause',
  'Cell',
  'Sink',
  'Deferred',
  'Exit',
  'Pull',
  'Fiber',
  'Ref',
  'Queue',
  'PubSub',
  'Scope',
  'Clock',
  'Console',
  'Logger',
  'Random',
  'DateTime',
  'FileSystem',
  'HttpClient',
])

const EFFECT_TYPE_NAMES: ReadonlySet<string> = new Set([
  'Effect',
  'Stream',
  'Layer',
  'Channel',
  'Cause',
  'Cell',
  'Sink',
  'Deferred',
  'Exit',
])

const isEffectOrigin = (path: string | null): boolean => path !== null && EFFECT_MODULES.has(path.split('/')[0] ?? '')

const isPipeOrigin = (path: string | null): boolean => path === 'pipe' || path === 'Function/pipe'

const memberNameOf = (node: ESTree.MemberExpression): string | null => {
  if (node.computed) {
    if (node.property.type !== 'Literal') return null
    return typeof node.property.value === 'string' ? node.property.value : null
  }
  return node.property.type === 'Identifier' ? node.property.name : null
}

const isEffectExpression = (node: ESTree.Node, getScope: GetScope): boolean => {
  const value = unwrapExpression(node)
  if (value.type === 'CallExpression') {
    const calleePath = originPathOf(value.callee, getScope)
    if (isPipeOrigin(calleePath)) {
      return value.arguments.some((argument) =>
        argument.type !== 'SpreadElement' && isEffectExpression(argument, getScope)
      )
    }
    if (isEffectOrigin(calleePath)) return true
    if (value.callee.type === 'MemberExpression' && memberNameOf(value.callee) === 'pipe') {
      return isEffectExpression(value.callee.object, getScope)
    }
    return false
  }
  if (value.type === 'Identifier' || value.type === 'MemberExpression') {
    return isEffectOrigin(originPathOf(value, getScope))
  }
  if (value.type === 'ConditionalExpression') {
    return isEffectExpression(value.consequent, getScope) || isEffectExpression(value.alternate, getScope)
  }
  if (value.type === 'LogicalExpression') {
    return isEffectExpression(value.left, getScope) || isEffectExpression(value.right, getScope)
  }
  if (value.type === 'SequenceExpression') {
    const last = value.expressions[value.expressions.length - 1]
    return last !== undefined && isEffectExpression(last, getScope)
  }
  return false
}

const typeMentionsEffect = (node: ESTree.Node, getScope: GetScope): boolean => {
  if (node.type === 'Identifier') {
    if (EFFECT_TYPE_NAMES.has(node.name)) return true
    const path = originPathOf(node, getScope)
    return path !== null && isEffectOrigin(path)
  }
  return childNodesOf(node).some((child) => typeMentionsEffect(child, getScope))
}

const isEffectFunction = (fn: FunctionNode, getScope: GetScope): boolean => {
  if ('generator' in fn && fn.generator === true) return true
  const returnType = 'returnType' in fn ? fn.returnType : null
  if (isAstNode(returnType) && typeMentionsEffect(returnType, getScope)) return true
  if (returnExpressionsOf(fn).some((expression) => isEffectExpression(expression, getScope))) return true
  const parent = fn.parent
  if (parent === null || parent.type !== 'CallExpression') return false
  if (!parent.arguments.some((argument) => argument === fn)) return false
  return isEffectOrigin(originPathOf(parent.callee, getScope))
}

const isInsideEffectFunction = (node: ESTree.Node, getScope: GetScope): boolean => {
  let current: ESTree.Node | null = node.parent ?? null
  while (current !== null) {
    if (isFunctionNode(current)) return isEffectFunction(current, getScope)
    current = current.parent ?? null
  }
  return false
}

const originLabel = (path: string): string => path.replaceAll('/', '.')

export const noUndeclaredDefect = defineRule({
  meta: metaNoUndeclaredDefect,
  create(context) {
    if (isExemptErrorSource(context.filename)) return {}
    const getScope: GetScope = (node) => context.sourceCode.getScope(node)
    const reported = new WeakSet<ESTree.Node>()

    const report = (node: ESTree.Node, found: string): void => {
      if (reported.has(node)) return
      reported.add(node)
      context.report({
        node,
        messageId: 'undeclaredDefect',
        data: { found, question: ERROR_LINE_QUESTION },
      })
    }

    const reportDefectOrigin = (node: ESTree.Node): boolean => {
      if (reported.has(node)) return true
      const path = originPathOf(node, getScope)
      if (path === null || !DEFECT_EXPORTS.has(path)) return false
      report(node, originLabel(path))
      return true
    }

    const isReferencedAlias = (node: ESTree.Node): boolean => {
      const parent = node.parent
      if (parent === null || parent.type !== 'VariableDeclarator' || parent.init !== node) return false
      if (parent.id.type !== 'Identifier') return false
      const variable = variableOfBinding(parent.id, getScope)
      if (variable === null) return false
      return variable.references.some((reference) => reference.identifier !== parent.id)
    }

    return {
      CallExpression(node: ESTree.CallExpression) {
        if (isInSourceTest(node)) return
        reportDefectOrigin(node.callee)
        for (const argument of node.arguments) {
          if (argument.type === 'SpreadElement') continue
          reportDefectOrigin(argument)
        }
      },
      MemberExpression(node: ESTree.MemberExpression) {
        if (reported.has(node) || isInSourceTest(node) || isReferencedAlias(node)) return
        reportDefectOrigin(node)
      },
      Identifier(node: IdentifierNode) {
        if (reported.has(node) || isInSourceTest(node) || isReferencedAlias(node)) return
        reportDefectOrigin(node)
      },
      ThrowStatement(node: ESTree.ThrowStatement) {
        if (isInSourceTest(node) || !isInsideEffectFunction(node, getScope)) return
        report(node, 'throw')
      },
    }
  },
})

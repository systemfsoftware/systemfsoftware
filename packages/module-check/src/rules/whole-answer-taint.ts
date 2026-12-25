import type { Node } from 'oxc-parser'
import { walk } from '../ast.js'
import type { DecisionUseContext } from './decision-context.js'
import { bindingKeyOf, declaratorKeyOf, type OutcomeCall } from './whole-answer-calls.js'

export interface Occurrence {
  readonly node: Node
  readonly call: OutcomeCall
}

export interface TaintPlan {
  readonly taints: ReadonlyMap<string, OutcomeCall>
  readonly occurrences: readonly Occurrence[]
}

const VALUE_TS_WRAPPERS: ReadonlySet<string> = new Set([
  'TSAsExpression',
  'TSSatisfiesExpression',
  'TSTypeAssertion',
  'TSNonNullExpression',
  'TSInstantiationExpression',
])

const isInTypePosition = (context: DecisionUseContext, node: Node): boolean => {
  let current: Node = node
  let parent = context.parentOf(current)
  while (parent !== undefined) {
    if (parent.type.startsWith('TS')) {
      if (!VALUE_TS_WRAPPERS.has(parent.type)) return true
      if ('typeAnnotation' in parent && parent.typeAnnotation === current) return true
      if ('expression' in parent && parent.expression !== current) return true
    }
    current = parent
    parent = context.parentOf(current)
  }
  return false
}

const taintOfExpression = (
  context: DecisionUseContext,
  node: Node,
  taints: ReadonlyMap<string, OutcomeCall>,
  callsByYield: ReadonlyMap<number, OutcomeCall>,
  seen: ReadonlySet<Node>,
): OutcomeCall | null => {
  if (seen.has(node)) return null
  const next = new Set(seen).add(node)
  if (node.type === 'Identifier') {
    const key = bindingKeyOf(context, node)
    return key === null ? null : taints.get(key) ?? null
  }
  if (node.type === 'YieldExpression') return callsByYield.get(node.start) ?? null
  if (node.type === 'ParenthesizedExpression' || node.type === 'TSSatisfiesExpression') {
    return taintOfExpression(context, node.expression, taints, callsByYield, next)
  }
  if (node.type === 'ConditionalExpression') {
    return taintOfExpression(context, node.consequent, taints, callsByYield, next) ??
      taintOfExpression(context, node.alternate, taints, callsByYield, next)
  }
  if (node.type === 'LogicalExpression') {
    return taintOfExpression(context, node.right, taints, callsByYield, next)
  }
  if (node.type === 'SequenceExpression') {
    const last = node.expressions[node.expressions.length - 1]
    return last === undefined ? null : taintOfExpression(context, last, taints, callsByYield, next)
  }
  if (node.type === 'AssignmentExpression' && node.left.type === 'Identifier') {
    return taintOfExpression(context, node.right, taints, callsByYield, next)
  }
  return null
}

const addTaint = (
  taints: Map<string, OutcomeCall>,
  key: string | null,
  call: OutcomeCall | null,
): boolean => {
  if (key === null || call === null || taints.has(key)) return false
  taints.set(key, call)
  return true
}

const forOfAlias = (
  context: DecisionUseContext,
  node: Node,
  taints: ReadonlyMap<string, OutcomeCall>,
  callsByYield: ReadonlyMap<number, OutcomeCall>,
): { readonly key: string; readonly call: OutcomeCall } | null => {
  if (node.type !== 'ForOfStatement') return null
  const right = node.right
  if (right.type !== 'ArrayExpression' || right.elements.length !== 1) return null
  const element = right.elements[0]
  if (element === null || element === undefined || element.type === 'SpreadElement') return null
  const call = taintOfExpression(context, element, taints, callsByYield, new Set())
  if (call === null) return null
  if (node.left.type === 'VariableDeclaration') {
    const declarator = node.left.declarations[0]
    if (declarator === undefined || declarator.id.type !== 'Identifier') return null
    return { key: declaratorKeyOf(declarator, declarator.id.name), call }
  }
  if (node.left.type === 'Identifier') {
    const key = bindingKeyOf(context, node.left)
    return key === null ? null : { key, call }
  }
  return null
}

export const buildTaintPlan = (
  context: DecisionUseContext,
  calls: readonly OutcomeCall[],
): TaintPlan => {
  const taints = new Map<string, OutcomeCall>()
  const callsByYield = new Map<number, OutcomeCall>()
  for (const call of calls) {
    callsByYield.set(call.yieldNode.start, call)
    addTaint(taints, call.rootKey, call)
  }
  let changed = true
  while (changed) {
    changed = false
    walk(context.model.program, (node) => {
      if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier' && node.init !== null) {
        const call = taintOfExpression(context, node.init, taints, callsByYield, new Set())
        changed = addTaint(taints, declaratorKeyOf(node, node.id.name), call) || changed
      }
      if (node.type === 'AssignmentExpression' && node.left.type === 'Identifier') {
        const call = taintOfExpression(context, node.right, taints, callsByYield, new Set())
        changed = addTaint(taints, bindingKeyOf(context, node.left), call) || changed
      }
      const forAlias = forOfAlias(context, node, taints, callsByYield)
      if (forAlias !== null) changed = addTaint(taints, forAlias.key, forAlias.call) || changed
    })
  }

  const occurrences: Occurrence[] = []
  walk(context.model.program, (node) => {
    if (node.type !== 'Identifier' || isInTypePosition(context, node)) return
    const key = bindingKeyOf(context, node)
    if (key === null) return
    const call = taints.get(key)
    if (call !== undefined) occurrences.push({ node, call })
  })
  for (const call of calls) {
    if (call.rootKey === null) occurrences.push({ node: call.yieldNode, call })
  }
  return { taints, occurrences }
}

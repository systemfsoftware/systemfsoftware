import type { Expression, Node } from 'oxc-parser'
import { memberNameOf, unwrapExpression } from '../ast.js'
import type { DecisionUseContext } from './decision-context.js'
import { isExpressionNode, isFunctionNode } from './decision-syntax.js'
import { effectExportNameOf, isEffectFlow, isEffectPipe } from './whole-answer-origins.js'

/** One function an effect goes through, with its arguments but not the effect itself. */
export interface Step {
  readonly node: Node
  readonly callee: Expression
  readonly args: readonly Node[]
}

const returnedBy = (fn: Node): Node | null => {
  if (!isFunctionNode(fn) || fn.body === null) return null
  if (fn.body.type !== 'BlockStatement') return fn.body
  const last = fn.body.body[fn.body.body.length - 1]
  return last?.type === 'ReturnStatement' ? last.argument : null
}

/** The steps `expression` puts the parameter `name` through, or `null` when it does not start from it. */
const stepsFrom = (context: DecisionUseContext, expression: Node, name: string): readonly Step[] | null => {
  if (!isExpressionNode(expression)) return null
  const node = unwrapExpression(expression)
  if (node.type === 'Identifier') return node.name === name ? [] : null
  if (node.type !== 'CallExpression') return null
  const callee = unwrapExpression(node.callee)
  if (callee.type === 'MemberExpression' && memberNameOf(callee) === 'pipe') {
    const before = stepsFrom(context, callee.object, name)
    return before === null ? null : [...before, ...stepsOfAll(context, node.arguments)]
  }
  const [first, ...rest] = node.arguments
  const before = first === undefined ? null : stepsFrom(context, first, name)
  if (before === null) return null
  if (callee.type === 'CallExpression') return [...before, ...stepsOf(context, callee)]
  if (isEffectPipe(context.model.originOfExpression(callee))) return [...before, ...stepsOfAll(context, rest)]
  return [...before, { node, callee, args: rest }]
}

const stepsOf = (context: DecisionUseContext, arm: Node): readonly Step[] => {
  if (!isExpressionNode(arm)) return []
  const node = unwrapExpression(arm)
  if (isFunctionNode(node)) {
    const parameter = node.params[0]
    const returned = returnedBy(node)
    if (parameter?.type !== 'Identifier' || returned === null) return []
    return stepsFrom(context, returned, parameter.name) ?? []
  }
  if (node.type !== 'CallExpression') return [{ node, callee: node, args: [] }]
  if (isEffectFlow(context.model.originOfExpression(node.callee))) return stepsOfAll(context, node.arguments)
  return [{ node, callee: node.callee, args: node.arguments }]
}

export const stepsOfAll = (context: DecisionUseContext, arms: readonly Node[]): readonly Step[] =>
  arms.flatMap((arm) => stepsOf(context, arm))

export interface Climb {
  readonly node: Node
  readonly steps: readonly Step[]
}

/** The expression around an operation and the steps it adds, or `null` when the effect ends there. */
export const climbSteps = (context: DecisionUseContext, node: Node): Climb | null => {
  const parent = context.parentOf(node)
  if (parent?.type === 'MemberExpression' && parent.object === node && memberNameOf(parent) === 'pipe') {
    const call = context.callCalleeOf(parent)
    return call === undefined
      ? null
      : { node: context.climbParens(call), steps: stepsOfAll(context, call.arguments) }
  }
  if (parent?.type !== 'CallExpression') return null
  const outer = context.climbParens(parent)
  if (parent.callee === node) return { node: outer, steps: [] }
  if (parent.arguments[0] !== node) return null
  const args = parent.arguments.slice(1)
  const origin = context.model.originOfExpression(parent.callee)
  if (isEffectPipe(origin)) return { node: outer, steps: stepsOfAll(context, args) }
  if (effectExportNameOf(origin) === null) return null
  return { node: outer, steps: [{ node: parent, callee: parent.callee, args }] }
}

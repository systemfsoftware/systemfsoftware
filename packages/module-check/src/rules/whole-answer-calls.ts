import type { CallExpression, Node, YieldExpression } from 'oxc-parser'
import { walk } from '../ast.js'
import type { DecisionUseContext } from './decision-context.js'
import { allowedWorkflowDecideCall, isKnownDecisionExpression, nearestFunctionOf } from './decision-policy.js'
import { isDecideFnOrigin } from './decision-syntax.js'
import { type DecisionShape, readDecisionShape } from './whole-answer-schema.js'

export interface OutcomeCall {
  readonly call: CallExpression
  readonly yieldNode: YieldExpression
  readonly decisionName: string
  readonly shape: DecisionShape
  readonly effectFnCall: CallExpression
  readonly rootKey: string | null
}

export interface UseState {
  uses: number
  listRead: boolean
  listLengthOnly: Node | null
  reported: boolean
}

export const newUseState = (): UseState => ({
  uses: 0,
  listRead: false,
  listLengthOnly: null,
  reported: false,
})

export const declaratorKeyOf = (declarator: Node, name: string): string => `inner:${name}@${String(declarator.start)}`

const topLevelKeyOf = (name: string): string => `top:${name}`

export const bindingKeyOf = (context: DecisionUseContext, identifier: Node): string | null => {
  const binding = context.model.bindingOf(identifier)
  if (binding === null) return null
  if (binding.kind === 'top') return topLevelKeyOf(binding.name)
  if (binding.kind !== 'inner' || binding.declaredBy === null) return null
  return `inner:${binding.name}@${String(binding.declaredBy.start)}`
}

const holderOf = (context: DecisionUseContext, declarator: Node): Node | undefined => {
  const declaration = context.parentOf(declarator)
  if (declaration?.type !== 'VariableDeclaration') return undefined
  const holder = context.parentOf(declaration)
  if (holder?.type === 'ExportNamedDeclaration' && holder.declaration === declaration) {
    return context.parentOf(holder)
  }
  return holder
}

const rootKeyOf = (context: DecisionUseContext, yieldNode: YieldExpression): string | null => {
  const top = context.climbParens(yieldNode)
  const parent = context.parentOf(top)
  if (parent?.type === 'VariableDeclarator' && parent.init === top && parent.id.type === 'Identifier') {
    const holder = holderOf(context, parent)
    return holder?.type === 'Program'
      ? topLevelKeyOf(parent.id.name)
      : declaratorKeyOf(parent, parent.id.name)
  }
  if (parent?.type === 'AssignmentExpression' && parent.right === top && parent.left.type === 'Identifier') {
    return bindingKeyOf(context, parent.left)
  }
  return null
}

export const collectOutcomeCalls = (context: DecisionUseContext): readonly OutcomeCall[] => {
  const calls: OutcomeCall[] = []
  walk(context.model.program, (node) => {
    if (node.type !== 'CallExpression') return
    if (!isDecideFnOrigin(context.model.originOfExpression(node.callee))) return
    if (!allowedWorkflowDecideCall(context, node)) return
    const first = node.arguments[0]
    if (first === undefined || first.type === 'SpreadElement') return
    if (!isKnownDecisionExpression(context, first)) return
    const origin = context.model.originOfExpression(first)
    if (origin.kind !== 'declaration') return
    const yieldNode = context.parentOf(context.climbParens(node))
    if (yieldNode?.type !== 'YieldExpression') return
    const fn = nearestFunctionOf(context, yieldNode)
    if (fn === undefined) return
    const effectFnCall = context.parentOf(fn)
    if (effectFnCall?.type !== 'CallExpression') return
    calls.push({
      call: node,
      yieldNode,
      decisionName: origin.name,
      shape: readDecisionShape(context.project, origin),
      effectFnCall,
      rootKey: rootKeyOf(context, yieldNode),
    })
  })
  return calls
}

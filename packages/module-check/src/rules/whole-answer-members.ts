import type { Node } from 'oxc-parser'
import { memberNameOf } from '../ast.js'
import type { DecisionUseContext } from './decision-context.js'
import { calleeText, isExpressionNode } from './decision-syntax.js'
import type { OutcomeCall, UseState } from './whole-answer-calls.js'
import { fieldFix, forcedMessage, halfMessage, listMessage } from './whole-answer-messages.js'

type Report = (node: Node, found: string, fix: string) => void

const LIST_ITERATIONS: ReadonlySet<string> = new Set([
  'map',
  'flatMap',
  'forEach',
  'reduce',
  'reduceRight',
  'values',
])

const isSwitched = (context: DecisionUseContext, member: Node): boolean => {
  const top = context.climbParens(member)
  const parent = context.parentOf(top)
  return parent?.type === 'SwitchStatement' && parent.discriminant === top
}

const classifyListMember = (
  context: DecisionUseContext,
  call: OutcomeCall,
  member: Node,
  state: UseState,
  report: Report,
): void => {
  if (member.type !== 'MemberExpression') return
  const name = memberNameOf(member)
  const text = isExpressionNode(member) ? calleeText(member) : '[...]'
  if (name !== null && LIST_ITERATIONS.has(name)) {
    const callNode = context.callCalleeOf(member)
    if (callNode !== undefined && (name === 'values' || callNode.arguments.length > 0)) {
      state.listRead = true
      return
    }
    const message = listMessage(call.decisionName, `is accessed as \`${text}\` without calling it over every member`)
    report(member, message.found, message.fix)
    return
  }
  if (name === 'length') {
    state.listLengthOnly ??= member
    return
  }
  const what = name === null ? 'a computed position' : `\`${text}\``
  const message = listMessage(call.decisionName, `is read at one position (${what}) instead of going over every member`)
  report(member, message.found, message.fix)
}

export const classifyMember = (
  context: DecisionUseContext,
  call: OutcomeCall,
  member: Node,
  outer: Node,
  state: UseState,
  report: Report,
): void => {
  if (member.type !== 'MemberExpression') return
  if (member.object !== outer) {
    if (member.computed && member.property === outer) {
      const message = forcedMessage(call.decisionName, 'a computed member key')
      report(member, message.found, message.fix)
    }
    return
  }
  if (call.shape.list) {
    classifyListMember(context, call, member, state, report)
    return
  }
  if (call.shape.singleVariant) return
  if (memberNameOf(member) === '_tag' && isSwitched(context, member)) {
    const message = halfMessage(call.decisionName, 'is read with a `switch`, which can leave a case out')
    report(member, message.found, message.fix)
    return
  }
  const what = memberNameOf(member) === null
    ? 'a computed field'
    : `field \`${isExpressionNode(member) ? calleeText(member) : '[...]'}\``
  const message = halfMessage(call.decisionName, `has ${what} read outside the match`, fieldFix)
  report(member, message.found, message.fix)
}

export const classifyDestructure = (
  call: OutcomeCall,
  node: Node,
  report: Report,
): void => {
  if (call.shape.singleVariant) return
  if (call.shape.list) {
    const message = listMessage(
      call.decisionName,
      'is destructured at one position instead of going over every member',
    )
    report(node, message.found, message.fix)
    return
  }
  const message = halfMessage(
    call.decisionName,
    'is destructured before its cases are matched',
    fieldFix,
  )
  report(node, message.found, message.fix)
}

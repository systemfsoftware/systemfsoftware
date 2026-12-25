import type { Node } from 'oxc-parser'
import { memberNameOf } from '../ast.js'
import type { DecisionUseContext } from './decision-context.js'
import { calleeText, isExpressionNode } from './decision-syntax.js'
import type { OutcomeCall, UseState } from './whole-answer-calls.js'
import { bindingKeyOf } from './whole-answer-calls.js'
import { forcedMessage, halfMessage, listMessage, switchFix } from './whole-answer-messages.js'

type Report = (node: Node, found: string, fix: string) => void

const LIST_ITERATIONS: ReadonlySet<string> = new Set([
  'map',
  'flatMap',
  'forEach',
  'reduce',
  'reduceRight',
  'values',
])

const switchOfDiscriminant = (context: DecisionUseContext, member: Node): Node | null => {
  const top = context.climbParens(member)
  const parent = context.parentOf(top)
  return parent?.type === 'SwitchStatement' && parent.discriminant === top ? parent : null
}

const classifySwitch = (
  call: OutcomeCall,
  switchNode: Node,
  report: Report,
): void => {
  if (switchNode.type !== 'SwitchStatement') return
  const hasDefault = switchNode.cases.some((item) => item.test === null)
  if (hasDefault) {
    const message = halfMessage(call.decisionName, 'is switched with a `default` case', switchFix)
    report(switchNode, message.found, message.fix)
    return
  }
  if (switchNode.cases.length === 0) {
    const message = halfMessage(call.decisionName, 'is switched with no cases to read', switchFix)
    report(switchNode, message.found, message.fix)
  }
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

export const isInsideAcceptedTagSwitch = (
  context: DecisionUseContext,
  call: OutcomeCall,
  node: Node,
  taints: ReadonlyMap<string, OutcomeCall>,
): boolean => {
  let current = node
  let inCase = false
  for (;;) {
    const parent = context.parentOf(current)
    if (parent === undefined) return false
    if (parent.type === 'SwitchCase' && parent.consequent.some((statement) => statement === current)) {
      inCase = true
    }
    if (parent.type === 'SwitchStatement') {
      if (!inCase) return false
      if (parent.cases.length === 0 || parent.cases.some((item) => item.test === null)) return false
      const discriminant = context.climbParens(parent.discriminant)
      if (discriminant.type !== 'MemberExpression' || memberNameOf(discriminant) !== '_tag') return false
      const object = context.climbParens(discriminant.object)
      if (object.type !== 'Identifier') return false
      const key = bindingKeyOf(context, object)
      return key !== null && taints.get(key) === call
    }
    current = parent
  }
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
  const name = memberNameOf(member)
  if (name === '_tag') {
    if (call.shape.list) {
      const message = listMessage(
        call.decisionName,
        'is tested by `_tag` as one value instead of going over every member',
      )
      report(member, message.found, message.fix)
      return
    }
    if (call.shape.singleVariant) return
    const switchNode = switchOfDiscriminant(context, member)
    if (switchNode !== null) {
      classifySwitch(call, switchNode, report)
      return
    }
    const message = halfMessage(call.decisionName, 'is tested by one `_tag` outside an exhaustive `switch`', switchFix)
    report(member, message.found, message.fix)
    return
  }
  if (call.shape.list) {
    classifyListMember(context, call, member, state, report)
    return
  }
  if (call.shape.singleVariant) return
  const what = name === null
    ? 'a computed member'
    : `\`${isExpressionNode(member) ? calleeText(member) : '[...]'}\``
  const message = halfMessage(
    call.decisionName,
    `is read through ${what} without matching its cases`,
    'match every case with `Match.value(outcome)` closed by `Match.tagsExhaustive({ ... })` or `Match.exhaustive` before reading its fields',
  )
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
    'match every case with `Match.value(outcome)` closed by `Match.tagsExhaustive({ ... })` or `Match.exhaustive` before destructuring',
  )
  report(node, message.found, message.fix)
}

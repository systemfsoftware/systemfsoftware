import type { Node } from 'oxc-parser'
import type { DecisionUseContext } from './decision-context.js'
import { calleeText, isExpressionNode } from './decision-syntax.js'
import type { OutcomeCall, UseState } from './whole-answer-calls.js'
import { newUseState } from './whole-answer-calls.js'
import { analyzeMatchFromValue, analyzeOutcomePipe, isMatchValueCall } from './whole-answer-match.js'
import { classifyDestructure, classifyMember, isInsideAcceptedTagSwitch } from './whole-answer-members.js'
import { answerFix, dropFix, droppedMessage, forcedMessage, halfMessage, switchFix } from './whole-answer-messages.js'
import {
  effectHandlerKindOf,
  forcedAnswerOf,
  isEffectPipe,
  matchExportNameOf,
  matchStepOfName,
  predicateAnswerOf,
} from './whole-answer-origins.js'
import type { TaintPlan } from './whole-answer-taint.js'

type Report = (node: Node, found: string, fix: string) => void
type Climb = { readonly kind: 'alias' } | { readonly kind: 'expr'; readonly node: Node }

const climbOccurrence = (context: DecisionUseContext, node: Node): Climb => {
  let current = node
  for (;;) {
    const parent = context.parentOf(current)
    if (parent === undefined) return { kind: 'expr', node: current }
    if (
      (parent.type === 'ParenthesizedExpression' || parent.type === 'TSSatisfiesExpression' ||
        parent.type === 'ChainExpression') && parent.expression === current
    ) {
      current = parent
      continue
    }
    if (parent.type === 'ConditionalExpression') {
      if (parent.consequent === current || parent.alternate === current) {
        current = parent
        continue
      }
      return { kind: 'expr', node: current }
    }
    if (parent.type === 'LogicalExpression') {
      if (parent.right === current) {
        current = parent
        continue
      }
      return { kind: 'expr', node: current }
    }
    if (parent.type === 'SequenceExpression') {
      if (parent.expressions[parent.expressions.length - 1] === current) {
        current = parent
        continue
      }
      return { kind: 'expr', node: current }
    }
    if (parent.type === 'AssignmentExpression') {
      if (parent.right === current && parent.left.type === 'Identifier') return { kind: 'alias' }
      return { kind: 'expr', node: current }
    }
    if (parent.type === 'VariableDeclarator' && parent.init === current && parent.id.type === 'Identifier') {
      return { kind: 'alias' }
    }
    return { kind: 'expr', node: current }
  }
}

const classifyCall = (
  context: DecisionUseContext,
  call: OutcomeCall,
  callNode: Node,
  outer: Node,
  state: UseState,
  report: Report,
): void => {
  if (callNode.type !== 'CallExpression') return
  if (callNode.callee === outer) {
    const message = forcedMessage(call.decisionName, 'a direct call')
    report(callNode, message.found, message.fix)
    return
  }
  const index = callNode.arguments.findIndex((argument) => argument === outer)
  if (index < 0) return
  const calleeOrigin = isExpressionNode(callNode.callee)
    ? context.model.originOfExpression(callNode.callee)
    : null
  if (calleeOrigin === null) return
  const callee = calleeText(callNode.callee)
  if (isMatchValueCall(context, callNode) && index === 0) {
    analyzeMatchFromValue(context, call, callNode, report)
    return
  }
  if (isEffectPipe(calleeOrigin) && index === 0) {
    analyzeOutcomePipe(context, call, callNode, report)
    return
  }
  if (forcedAnswerOf(calleeOrigin) !== null) {
    const message = forcedMessage(call.decisionName, `\`${callee}\``)
    report(callNode, message.found, message.fix)
    return
  }
  if (predicateAnswerOf(calleeOrigin) !== null) {
    const message = halfMessage(call.decisionName, `is tested by \`${callee}\``, answerFix)
    report(callNode, message.found, message.fix)
    return
  }
  const handler = effectHandlerKindOf(calleeOrigin)
  if (handler === 'forced') {
    const message = forcedMessage(call.decisionName, `\`${callee}\``)
    report(callNode, message.found, message.fix)
    return
  }
  if (handler === 'swallowed') {
    const message = forcedMessage(call.decisionName, `\`${callee}\``)
    report(callNode, message.found, message.fix)
    return
  }
  const step = matchStepOfName(matchExportNameOf(calleeOrigin))
  if (step === 'open') {
    const message = halfMessage(
      call.decisionName,
      `is matched with \`${callee}\`, which leaves a case open`,
      'close the match with `Match.tagsExhaustive({ ... })` or `Match.exhaustive`',
    )
    report(callNode, message.found, message.fix)
  }
}

const classifyOuter = (
  context: DecisionUseContext,
  call: OutcomeCall,
  outer: Node,
  state: UseState,
  taints: ReadonlyMap<string, OutcomeCall>,
  report: Report,
): void => {
  const parent = context.parentOf(outer)
  if (parent === undefined) return
  if (parent.type === 'ExpressionStatement' && parent.expression === outer) {
    const message = droppedMessage(call.decisionName)
    report(outer, message.found, message.fix)
    return
  }
  if (parent.type === 'ReturnStatement' && parent.argument === outer) return
  if (parent.type === 'ArrowFunctionExpression' && parent.body === outer) return
  if (parent.type === 'Property') {
    if (parent.value === outer) return
    if (parent.computed && parent.key === outer) {
      const message = forcedMessage(call.decisionName, 'an object key')
      report(outer, message.found, message.fix)
    }
    return
  }
  if (
    parent.type === 'ArrayExpression' || parent.type === 'AssignmentPattern' ||
    parent.type === 'NewExpression' || parent.type === 'AwaitExpression' || parent.type === 'YieldExpression'
  ) return
  if (parent.type === 'SpreadElement') {
    if (call.shape.list) state.listRead = true
    return
  }
  if (parent.type === 'VariableDeclarator' && parent.init === outer) {
    if (parent.id.type !== 'Identifier' && !isInsideAcceptedTagSwitch(context, call, outer, taints)) {
      classifyDestructure(call, parent.id, report)
    }
    return
  }
  if (parent.type === 'AssignmentExpression') {
    if (parent.left === outer) {
      const message = halfMessage(call.decisionName, 'is reassigned or overwritten', dropFix(call.decisionName))
      report(outer, message.found, message.fix)
      return
    }
    if (parent.right === outer) {
      if (parent.left.type === 'Identifier') return
      if (
        (parent.left.type === 'ObjectPattern' || parent.left.type === 'ArrayPattern') &&
        !isInsideAcceptedTagSwitch(context, call, outer, taints)
      ) {
        classifyDestructure(call, parent.left, report)
      }
      return
    }
  }
  if (parent.type === 'MemberExpression') {
    if (isInsideAcceptedTagSwitch(context, call, outer, taints)) return
    classifyMember(context, call, parent, outer, state, report)
    return
  }
  if (parent.type === 'CallExpression') {
    classifyCall(context, call, parent, outer, state, report)
    return
  }
  if (parent.type === 'SwitchStatement' && parent.discriminant === outer) {
    const message = halfMessage(call.decisionName, 'is switched on as a whole instead of its `_tag`', switchFix)
    report(parent, message.found, message.fix)
    return
  }
  if (parent.type === 'ForOfStatement' && parent.right === outer) {
    if (call.shape.list) state.listRead = true
    else {
      const message = halfMessage(call.decisionName, 'is iterated as a list before its cases are read', answerFix)
      report(parent, message.found, message.fix)
    }
    return
  }
  if (parent.type === 'ForInStatement' && parent.right === outer) {
    const message = halfMessage(call.decisionName, 'is iterated by key before its cases are read', answerFix)
    report(parent, message.found, message.fix)
    return
  }
  if (parent.type === 'UnaryExpression') {
    const message = parent.operator === 'void'
      ? droppedMessage(call.decisionName)
      : halfMessage(call.decisionName, `is inspected with \`${parent.operator}\``, answerFix)
    report(parent, message.found, message.fix)
    return
  }
  if (
    parent.type === 'TSAsExpression' || parent.type === 'TSTypeAssertion' ||
    parent.type === 'TSNonNullExpression'
  ) {
    const what = parent.type === 'TSNonNullExpression' ? 'a non-null assertion `!`' : 'a type assertion'
    const message = forcedMessage(call.decisionName, what)
    report(parent, message.found, message.fix)
    return
  }
  if (parent.type === 'BinaryExpression') {
    const message = halfMessage(call.decisionName, 'is compared as a whole value before its cases are read', switchFix)
    report(parent, message.found, message.fix)
    return
  }
  if (
    parent.type === 'LogicalExpression' || (parent.type === 'ConditionalExpression' && parent.test === outer) ||
    ((parent.type === 'IfStatement' || parent.type === 'WhileStatement' || parent.type === 'DoWhileStatement') &&
      parent.test === outer) ||
    (parent.type === 'ForStatement' && parent.test === outer)
  ) {
    const message = halfMessage(call.decisionName, 'is tested as a value before its cases are read', switchFix)
    report(parent, message.found, message.fix)
    return
  }
  if (parent.type === 'TemplateLiteral' || parent.type === 'TaggedTemplateExpression') {
    const message = forcedMessage(call.decisionName, 'string coercion')
    report(parent, message.found, message.fix)
    return
  }
  if (parent.type === 'ThrowStatement') {
    const message = forcedMessage(call.decisionName, '`throw`')
    report(parent, message.found, message.fix)
  }
}

export const classifyOccurrences = (
  context: DecisionUseContext,
  calls: readonly OutcomeCall[],
  plan: TaintPlan,
): Map<OutcomeCall, UseState> => {
  const states = new Map<OutcomeCall, UseState>()
  for (const call of calls) states.set(call, newUseState())
  const seen = new Set<string>()
  for (const occurrence of plan.occurrences) {
    const state = states.get(occurrence.call)
    if (state === undefined || state.reported) continue
    const climbed = climbOccurrence(context, occurrence.node)
    if (climbed.kind === 'alias') continue
    const outer = climbed.node
    const key = `${String(occurrence.call.call.start)}:${outer.type}:${String(outer.start)}`
    if (seen.has(key)) continue
    seen.add(key)
    state.uses += 1
    const report: Report = (node, found, fix) => {
      state.reported = true
      context.report(node, 'whole-answer', found, fix)
    }
    classifyOuter(context, occurrence.call, outer, state, plan.taints, report)
  }
  return states
}

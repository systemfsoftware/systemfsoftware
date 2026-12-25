import type { Node } from 'oxc-parser'
import { memberNameOf } from '../ast.js'
import type { DecisionUseContext } from './decision-context.js'
import { calleeText, isExpressionNode } from './decision-syntax.js'
import type { OutcomeCall } from './whole-answer-calls.js'
import { forcedMessage, swallowedMessage } from './whole-answer-messages.js'
import { effectHandlerKindOf, isEffectPipe } from './whole-answer-origins.js'

type Report = (node: Node, found: string, fix: string) => void

const originOfArm = (context: DecisionUseContext, arm: Node) => {
  if (arm.type === 'CallExpression') {
    return isExpressionNode(arm.callee) ? context.model.originOfExpression(arm.callee) : null
  }
  return isExpressionNode(arm) ? context.model.originOfExpression(arm) : null
}

const armText = (arm: Node): string =>
  arm.type === 'CallExpression'
    ? calleeText(arm.callee)
    : isExpressionNode(arm)
    ? calleeText(arm)
    : 'an arm'

const inspectPipeArms = (
  context: DecisionUseContext,
  call: OutcomeCall,
  arms: readonly Node[],
  report: Report,
): boolean => {
  for (const arm of arms) {
    if (arm.type === 'SpreadElement') continue
    const origin = originOfArm(context, arm)
    if (origin === null) continue
    const kind = effectHandlerKindOf(origin)
    if (kind === null) continue
    if (kind === 'named') return true
    const message = kind === 'forced'
      ? forcedMessage(call.decisionName, `\`${armText(arm)}\``)
      : swallowedMessage(call.decisionName, `\`${armText(arm)}\``)
    report(arm, message.found, message.fix)
    return true
  }
  return false
}

export const checkEffectErrors = (
  context: DecisionUseContext,
  call: OutcomeCall,
  report: Report,
): void => {
  if (call.shape.errorless) return
  let current: Node = context.climbParens(call.effectFnCall)
  for (;;) {
    const parent = context.parentOf(current)
    if (parent === undefined) return
    if (parent.type === 'ParenthesizedExpression' && parent.expression === current) {
      current = parent
      continue
    }
    if (parent.type === 'MemberExpression' && parent.object === current) {
      if (memberNameOf(parent) !== 'pipe') return
      const pipeCall = context.callCalleeOf(parent)
      if (pipeCall === undefined) return
      if (inspectPipeArms(context, call, pipeCall.arguments, report)) return
      current = pipeCall
      continue
    }
    if (parent.type === 'CallExpression') {
      const calleeOrigin = isExpressionNode(parent.callee)
        ? context.model.originOfExpression(parent.callee)
        : null
      if (calleeOrigin !== null && isEffectPipe(calleeOrigin) && parent.arguments[0] === current) {
        if (inspectPipeArms(context, call, parent.arguments.slice(1), report)) return
        current = parent
        continue
      }
      if (calleeOrigin !== null && parent.arguments.some((argument) => argument === current)) {
        const kind = effectHandlerKindOf(calleeOrigin)
        if (kind === null) return
        if (kind === 'named') return
        const message = kind === 'forced'
          ? forcedMessage(call.decisionName, `\`${calleeText(parent.callee)}\``)
          : swallowedMessage(call.decisionName, `\`${calleeText(parent.callee)}\``)
        report(parent, message.found, message.fix)
      }
      return
    }
    return
  }
}

import type { CallExpression, Node } from 'oxc-parser'
import type { DecisionUseContext } from './decision-context.js'
import { calleeText, isExpressionNode } from './decision-syntax.js'
import type { OutcomeCall } from './whole-answer-calls.js'
import { forcedMessage, halfMessage, listMessage } from './whole-answer-messages.js'
import {
  effectHandlerKindOf,
  forcedAnswerOf,
  isEffectExport,
  isEffectPipe,
  matchExportNameOf,
  matchStepOfName,
  predicateAnswerOf,
} from './whole-answer-origins.js'

type Report = (node: Node, found: string, fix: string) => void

const matchStepOfArm = (
  context: DecisionUseContext,
  arm: Node,
): 'closed' | 'open' | 'partial' | 'value' | null => {
  const origin = stepOriginOf(context, arm)
  return origin === null ? null : matchStepOfName(matchExportNameOf(origin))
}

const openFix = 'close the match with `Match.tagsExhaustive({ ... })` or `Match.exhaustive`'

const analyzeMatchArms = (
  context: DecisionUseContext,
  call: OutcomeCall,
  arms: readonly Node[],
  anchor: Node,
  report: Report,
): void => {
  let closed = false
  for (const arm of arms) {
    if (closed) continue
    if (arm.type === 'SpreadElement') continue
    const step = matchStepOfArm(context, arm)
    if (step === 'open') {
      const text = arm.type === 'CallExpression'
        ? calleeText(arm.callee)
        : isExpressionNode(arm)
        ? calleeText(arm)
        : 'this match step'
      report(arm, `decision \`${call.decisionName}\` is matched with \`${text}\`, which leaves a case open`, openFix)
      return
    }
    if (step === 'closed') closed = true
  }
  if (!closed) {
    report(
      anchor,
      `decision \`${call.decisionName}\` is matched with \`Match.value\` without closing every case`,
      openFix,
    )
  }
}

export const analyzeMatchFromValue = (
  context: DecisionUseContext,
  call: OutcomeCall,
  matchValueCall: CallExpression,
  report: Report,
): void => {
  if (call.shape.list) {
    const message = listMessage(call.decisionName, 'is matched as one value instead of going over every member')
    report(matchValueCall, message.found, message.fix)
    return
  }
  const current = context.climbParens(matchValueCall)
  const parent = context.parentOf(current)
  if (parent?.type === 'MemberExpression' && parent.object === current) {
    const pipeCall = context.callCalleeOf(parent)
    if (pipeCall !== undefined) {
      analyzeMatchArms(context, call, pipeCall.arguments, current, report)
      return
    }
  }
  if (parent?.type === 'CallExpression') {
    const calleeOrigin = context.model.originOfExpression(parent.callee)
    if (isEffectPipe(calleeOrigin) && parent.arguments[0] === current) {
      analyzeMatchArms(context, call, parent.arguments.slice(1), current, report)
      return
    }
    const calleeName = matchExportNameOf(calleeOrigin)
    if (parent.arguments[0] === current && matchStepOfName(calleeName) === 'closed') return
    if (parent.arguments[0] === current && matchStepOfName(calleeName) === 'open') {
      report(
        parent,
        `decision \`${call.decisionName}\` is matched with \`Match.${calleeName ?? 'open'}\`, which leaves a case open`,
        openFix,
      )
      return
    }
  }
  analyzeMatchArms(context, call, [], current, report)
}

const stepOriginOf = (context: DecisionUseContext, step: Node) => {
  if (step.type === 'CallExpression') {
    return isExpressionNode(step.callee) ? context.model.originOfExpression(step.callee) : null
  }
  return isExpressionNode(step) ? context.model.originOfExpression(step) : null
}

const isMatchValueReference = (context: DecisionUseContext, node: Node): boolean => {
  if (node.type === 'CallExpression' || !isExpressionNode(node)) return false
  return matchExportNameOf(context.model.originOfExpression(node)) === 'value'
}

const reportMatchStep = (
  context: DecisionUseContext,
  call: OutcomeCall,
  step: Node,
  report: Report,
): void => {
  const origin = stepOriginOf(context, step)
  if (origin === null) return
  const text = step.type === 'CallExpression'
    ? calleeText(step.callee)
    : isExpressionNode(step)
    ? calleeText(step)
    : 'this match step'
  const forced = forcedAnswerOf(origin)
  if (forced !== null) {
    const message = forcedMessage(call.decisionName, `\`${text}\``)
    report(step, message.found, message.fix)
    return
  }
  const predicate = predicateAnswerOf(origin)
  if (predicate !== null) {
    const message = halfMessage(call.decisionName, `is tested by \`${text}\``, 'read every case of the outcome')
    report(step, message.found, message.fix)
    return
  }
  const handler = effectHandlerKindOf(origin)
  if (handler === 'forced') {
    const message = forcedMessage(call.decisionName, `\`${text}\``)
    report(step, message.found, message.fix)
    return
  }
  if (handler === 'swallowed') {
    const message = forcedMessage(call.decisionName, `\`${text}\``)
    report(step, message.found, message.fix)
  }
}

export const analyzeOutcomePipe = (
  context: DecisionUseContext,
  call: OutcomeCall,
  pipeCall: CallExpression,
  report: Report,
): void => {
  const steps = pipeCall.arguments.slice(1)
  for (const [index, step] of steps.entries()) {
    if (step.type === 'SpreadElement') continue
    if (isMatchValueReference(context, step)) {
      analyzeMatchArms(context, call, steps.slice(index + 1), pipeCall, report)
      return
    }
    reportMatchStep(context, call, step, report)
  }
}

export const isPipeOn = (context: DecisionUseContext, call: CallExpression, node: Node): boolean =>
  call.arguments[0] === node && isEffectPipe(context.model.originOfExpression(call.callee))

export const isMatchValueCall = (context: DecisionUseContext, call: CallExpression): boolean =>
  isEffectExport(context.model.originOfExpression(call.callee), 'Match', 'value')

import type { MemberExpression, Node } from 'oxc-parser'
import { memberNameOf } from '../ast.js'
import type { Origin } from '../origin.js'
import type { DecisionUseContext } from './decision-context.js'
import { describeBadDecideContext, describeDecisionRefusal, describeMemberRefusal } from './decision-messages.js'
import { decisionNameOf } from './decision-origins.js'
import { allowedDecisionPosition, allowedWorkflowDecideCall, isKnownDecisionExpression } from './decision-policy.js'
import {
  allowedShapesFix,
  argumentText,
  BOUNDARY_CONSTRUCTOR_MEMBERS,
  calleeText,
  directHopFix,
  isDecideFnOrigin,
  isExternalUnresolved,
  opaqueDetail,
  TEST_CODE_FIX,
} from './decision-syntax.js'

export const refuseDecisionValue = (context: DecisionUseContext, node: Node, origin: Origin): void => {
  const name = decisionNameOf(origin)
  const refusal = describeDecisionRefusal(context, node, name)
  context.report(node, 'decision-call', refusal.found, refusal.fix)
}

export const handleDecideReference = (context: DecisionUseContext, node: Node): void => {
  const call = context.callCalleeOf(node)
  if (call !== undefined && allowedWorkflowDecideCall(context, call)) {
    const first = call.arguments[0]
    if (first !== undefined && first.type !== 'SpreadElement' && !isKnownDecisionExpression(context, first)) {
      const hasDecisionLater = call.arguments.slice(1).some((argument) =>
        argument.type !== 'SpreadElement' && isKnownDecisionExpression(context, argument)
      )
      if (!hasDecisionLater) {
        const origin = context.model.originOfExpression(first)
        const detail = origin.kind === 'unknown'
          ? 'it is a parameter or an unresolved value'
          : origin.kind === 'declaration'
          ? `\`${origin.name}\` is not made by \`Workflow.make\``
          : origin.kind === 'opaque' || origin.kind === 'unresolved'
          ? opaqueDetail(origin)
          : 'it does not resolve to a decision'
        context.report(
          first,
          'decision-call',
          `\`Workflow.decide\` first argument ${argumentText(first)} is not a known decision: ${detail}`,
          'pass a decision declared as `const name = Workflow.make(...)` directly as the first argument',
        )
      }
    }
    return
  }
  if (context.testCode) {
    context.report(
      node,
      'decision-call',
      '`Workflow.decide` is used in test code',
      TEST_CODE_FIX,
    )
    return
  }
  const refusal = describeBadDecideContext(context, node)
  context.report(
    node,
    'decision-call',
    `\`Workflow.decide\` is ${refusal}`,
    "move `yield* Workflow.decide(decision, command)` directly into the generator body of a named `Effect.fn('<name>')` with no alias",
  )
}

export const handleMember = (context: DecisionUseContext, member: MemberExpression): boolean => {
  const origin = context.model.originOfExpression(member)
  const objectOrigin = context.model.originOfExpression(member.object)
  const memberName = memberNameOf(member)
  const objectIsDecision = context.isDecisionBase(objectOrigin)

  if (objectIsDecision) {
    const name = decisionNameOf(objectOrigin)
    if (memberName === null) {
      context.report(
        member,
        'opaque-hop',
        `computed member access on decision \`${name}\` cannot be checked`,
        `a decision has no member to read; ${allowedShapesFix(name)}`,
      )
      return true
    }
    const refusal = describeMemberRefusal(context, member, name, memberName)
    context.report(member, 'decision-call', refusal.found, refusal.fix)
    return true
  }

  if (context.isDecisionValue(origin)) {
    if (allowedDecisionPosition(context, member)) return true
    refuseDecisionValue(context, member, origin)
    return true
  }

  if (isDecideFnOrigin(origin)) {
    if (member.computed) {
      context.report(
        member,
        'opaque-hop',
        'computed member access on `Workflow.decide` cannot be checked',
        'write `Workflow.decide(decision, command)` with a plain member name',
      )
      return true
    }
    handleDecideReference(context, member)
    return true
  }

  if (origin.kind === 'opaque' || origin.kind === 'unresolved') {
    if (objectOrigin.kind === 'opaque' || objectOrigin.kind === 'unresolved') return false
    if (memberName !== null && BOUNDARY_CONSTRUCTOR_MEMBERS.has(memberName)) return true
    if (isExternalUnresolved(origin)) return false
    const shape = memberName === null ? 'this computed member access' : `\`${calleeText(member)}\``
    const detail = objectOrigin.kind === 'module-namespace' && memberName === null
      ? 'computed member access on a module namespace'
      : opaqueDetail(origin)
    context.report(
      member,
      'opaque-hop',
      `cannot tell whether ${shape} is a decision: ${detail}`,
      directHopFix,
    )
    return true
  }

  return false
}

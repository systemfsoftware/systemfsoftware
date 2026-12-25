import type { Node } from 'oxc-parser'
import { propertyKeyNameOf, staticStringValue } from '../ast.js'
import type { DecisionUseContext } from './decision-context.js'
import { calleeText, isFunctionNode } from './decision-syntax.js'
import type { OutcomeCall } from './whole-answer-calls.js'
import { swallowedMessage } from './whole-answer-messages.js'
import { type EffectHandler, effectHandlerOf } from './whole-answer-origins.js'
import { climbSteps, type Step, stepsOfAll } from './whole-answer-steps.js'

type Report = (node: Node, found: string, fix: string) => void

const tagsNamedBy = (handler: EffectHandler, step: Step): readonly (string | null)[] => {
  const [named] = step.args
  if (named === undefined) return []
  if (handler === 'catchTag') {
    return named.type === 'ArrayExpression'
      ? named.elements.map((element) => staticStringValue(element))
      : [staticStringValue(named)]
  }
  if (named.type !== 'ObjectExpression') return []
  return named.properties.map((property) =>
    property.type === 'Property' ? propertyKeyNameOf(property.key, property.computed) : null
  )
}

const hasOrElse = (handler: EffectHandler, step: Step): boolean =>
  step.args.length > (handler === 'catchTag' ? 2 : 1)

/**
 * Walks the steps an operation goes through, in order, and reports the first one that handles an
 * error of the decision without its name. Naming an error with `catchTag` or `catchTags` settles it.
 */
export const checkEffectErrors = (
  context: DecisionUseContext,
  call: OutcomeCall,
  report: Report,
): void => {
  let left = call.shape.errors
  const refuses = (step: Step): boolean => {
    const handler = effectHandlerOf(context.model.originOfExpression(step.callee))
    if (handler === null) return false
    if (handler !== 'catch-all') {
      const named = new Set(tagsNamedBy(handler, step))
      left = left === null ? null : new Set([...left].filter((tag) => !named.has(tag)))
      if (!hasOrElse(handler, step)) return false
    }
    if (left?.size === 0) return false
    const message = swallowedMessage(call.decisionName, left, `\`${calleeText(step.callee)}\``)
    report(step.node, message.found, message.fix)
    return true
  }

  const generator = call.effectFnCall.arguments.findIndex((argument) => isFunctionNode(argument))
  let node = context.climbParens(call.effectFnCall)
  let steps = stepsOfAll(context, call.effectFnCall.arguments.slice(generator + 1))
  for (;;) {
    if (left?.size === 0 || steps.some(refuses)) return
    const climbed = climbSteps(context, node)
    if (climbed === null) return
    node = climbed.node
    steps = climbed.steps
  }
}

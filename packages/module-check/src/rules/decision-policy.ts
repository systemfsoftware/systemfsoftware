import type {
  ArrowFunctionExpression,
  CallExpression,
  Expression,
  Function as OxcFunction,
  MemberExpression,
  Node,
} from 'oxc-parser'
import { memberNameOf, propertyKeyNameOf, staticStringValue } from '../ast.js'
import type { Origin } from '../origin.js'
import type { DecisionUseContext } from './decision-context.js'
import { isDecisionValueOrigin } from './decision-origins.js'
import {
  DECIDE_FN_PATHS,
  EFFECT_MACHINE,
  isDecideFnOrigin,
  isEffectFnOrigin,
  isEffectFromResultOrigin,
  isExpressionNode,
  isFunctionNode,
  isMachineWorkOrigin,
  patternEntriesOf,
  samePath,
} from './decision-syntax.js'

const originOfIdentifierNode = (context: DecisionUseContext, node: Node): Origin | null => {
  if (!isExpressionNode(node) || node.type !== 'Identifier') return null
  return context.model.originOfExpression(node)
}

export const workflowTypeNameOf = (context: DecisionUseContext, identifier: Node): string | null => {
  if (identifier.type !== 'Identifier') return null
  const isWorkflowType = (name: string): boolean => name === 'MadeWorkflow' || name === 'WorkflowBrand'
  const parent = context.parentOf(identifier)
  if (
    parent?.type === 'TSQualifiedName' && parent.right === identifier && isWorkflowType(identifier.name)
  ) {
    let left: Node = parent.left
    while (left.type === 'TSQualifiedName') left = left.left
    if (left.type === 'Identifier' && context.model.bindingOf(left) !== null) {
      const origin = originOfIdentifierNode(context, left)
      if (origin?.kind === 'library' && origin.packageName === EFFECT_MACHINE && origin.path.length === 0) {
        return identifier.name
      }
    }
  }
  if (context.model.bindingOf(identifier) === null) return null
  const origin = originOfIdentifierNode(context, identifier)
  if (origin === null) return null
  if (
    origin.kind === 'library' && origin.packageName === EFFECT_MACHINE && origin.path.length === 1 &&
    isWorkflowType(origin.path[0] ?? '')
  ) return origin.path[0] ?? null
  return null
}

export const nearestFunctionOf = (
  context: DecisionUseContext,
  node: Node,
): OxcFunction | ArrowFunctionExpression | undefined => {
  let current = context.parentOf(node)
  while (current !== undefined) {
    if (isFunctionNode(current)) return current
    current = context.parentOf(current)
  }
  return undefined
}

const namedEffectFnGeneratorOf = (context: DecisionUseContext, fn: Node): boolean => {
  const outer = context.parentOf(fn)
  if (outer?.type !== 'CallExpression') return false
  const args: readonly Node[] = outer.arguments
  const index = args[0] === fn ? 0 : args[1] === fn ? 1 : -1
  if (index < 0 || index > 1) return false
  if (index === 1 && args[0]?.type !== 'ObjectExpression') return false
  const inner = outer.callee
  if (inner.type !== 'CallExpression') return false
  if (!isEffectFnOrigin(context.model.originOfExpression(inner.callee))) return false
  const nameArg = inner.arguments[0]
  if (nameArg === undefined || nameArg.type === 'SpreadElement') return false
  const name = staticStringValue(nameArg)
  return name !== null && name.trim() !== ''
}

export const isDirectTopLevelConstInit = (context: DecisionUseContext, call: CallExpression): boolean => {
  const top = context.climbParens(call)
  const declarator = context.parentOf(top)
  if (declarator?.type !== 'VariableDeclarator' || declarator.init !== top) return false
  if (declarator.id.type !== 'Identifier') return false
  const declaration = context.parentOf(declarator)
  if (declaration?.type !== 'VariableDeclaration' || declaration.kind !== 'const') return false
  const holder = context.parentOf(declaration)
  return holder?.type === 'Program' ||
    (holder?.type === 'ExportNamedDeclaration' && holder.declaration === declaration &&
      context.parentOf(holder)?.type === 'Program')
}

export const isKnownDecisionExpression = (context: DecisionUseContext, expression: Expression): boolean =>
  isDecisionValueOrigin(context.model.originOfExpression(expression), context.isDecisionDeclaration)

export const isInsideTypeQuery = (context: DecisionUseContext, node: Node): boolean => {
  let current = context.parentOf(node)
  while (current?.type === 'TSQualifiedName') current = context.parentOf(current)
  return current?.type === 'TSTypeQuery'
}

export const isPlainNamespaceMemberObject = (context: DecisionUseContext, node: Node): boolean => {
  const top = context.climbParens(node)
  const parent = context.parentOf(top)
  return parent?.type === 'MemberExpression' && parent.object === top && !parent.computed
}

export const allowedWorkflowDecideCall = (context: DecisionUseContext, call: CallExpression): boolean => {
  if (call.arguments.length !== 2) return false
  if (call.arguments.some((argument) => argument.type === 'SpreadElement')) return false
  const top = context.climbParens(call)
  const parent = context.parentOf(top)
  if (parent?.type !== 'YieldExpression' || !parent.delegate || parent.argument !== top) return false
  const fn = nearestFunctionOf(context, parent)
  if (fn === undefined || fn.type !== 'FunctionExpression' || !fn.generator) return false
  return namedEffectFnGeneratorOf(context, fn)
}

/** `it.prop(name, { subject: x.decide }, predicate)`: the runner calls the decision with the values it draws. */
const isPropertySubject = (context: DecisionUseContext, member: MemberExpression): boolean => {
  const top = context.climbParens(member)
  const property = context.parentOf(top)
  if (property?.type !== 'Property' || property.value !== top) return false
  if (propertyKeyNameOf(property.key, property.computed) !== 'subject') return false
  const options = context.parentOf(property)
  if (options?.type !== 'ObjectExpression') return false
  const call = context.parentOf(options)
  if (call?.type !== 'CallExpression' || call.arguments[1] !== options || call.arguments.length < 3) return false
  return call.callee.type === 'MemberExpression' && memberNameOf(call.callee) === 'prop'
}

export const allowedDecideMemberCall = (context: DecisionUseContext, member: MemberExpression): boolean => {
  if (member.computed) return false
  if (memberNameOf(member) !== 'decide') return false
  if (!context.testFile && !context.effectMachinePackage) return false
  if (context.testFile && isPropertySubject(context, member)) return true
  const call = context.callCalleeOf(member)
  if (call === undefined) return false
  if (call.arguments.length !== 1 || call.arguments[0]?.type === 'SpreadElement') return false
  const wrapper = context.parentOf(context.climbParens(call))
  if (
    wrapper?.type === 'CallExpression' &&
    wrapper.arguments.some((argument) => argument === context.climbParens(call)) &&
    isEffectFromResultOrigin(context.model.originOfExpression(wrapper.callee))
  ) return false
  return true
}

export const allowedDecisionPosition = (context: DecisionUseContext, node: Node): boolean => {
  const top = context.climbParens(node)
  const parent = context.parentOf(top)
  if (parent === undefined) return false
  if (parent.type === 'CallExpression' && parent.arguments[0] === top) {
    return isDecideFnOrigin(context.model.originOfExpression(parent.callee))
  }
  if (parent.type === 'Property' && parent.value === top) {
    if (propertyKeyNameOf(parent.key, parent.computed) !== 'workflow') return false
    const object = context.parentOf(parent)
    if (object?.type !== 'ObjectExpression') return false
    const decideProperty = context.parentOf(object)
    if (decideProperty?.type !== 'Property' || decideProperty.value !== object) return false
    if (propertyKeyNameOf(decideProperty.key, decideProperty.computed) !== 'decide') return false
    const options = context.parentOf(decideProperty)
    if (options?.type !== 'ObjectExpression') return false
    const call = context.parentOf(options)
    if (call?.type !== 'CallExpression' || call.arguments[1] !== options) return false
    return isMachineWorkOrigin(context.model.originOfExpression(call.callee))
  }
  return false
}

export const checkWorkflowDecideDestructuring = (
  context: DecisionUseContext,
  declarator: Node,
): void => {
  if (declarator.type !== 'VariableDeclarator' || declarator.init === null) return
  if (declarator.id.type === 'Identifier') return
  const initOrigin = context.model.originOfExpression(declarator.init)
  if (initOrigin.kind !== 'library' || initOrigin.packageName !== EFFECT_MACHINE) return
  for (const entry of patternEntriesOf(declarator.id)) {
    if (entry.rest) continue
    if (!DECIDE_FN_PATHS.some((path) => samePath(path, [...initOrigin.path, ...entry.path]))) continue
    const localName = entry.node.type === 'Identifier' ? entry.node.name : entry.path.join('.')
    context.report(
      entry.node,
      'decision-call',
      `\`Workflow.decide\` is aliased as \`${localName}\` by destructuring`,
      "call `yield* Workflow.decide(decision, command)` directly in the body of a named `Effect.fn('<name>')` with no alias",
    )
  }
}

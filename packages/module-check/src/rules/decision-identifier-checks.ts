import type { ImportExpression, Node } from 'oxc-parser'
import { staticStringValue } from '../ast.js'
import type { Origin } from '../model.js'
import type { DecisionUseContext } from './decision-context.js'
import { handleDecideReference, refuseDecisionValue } from './decision-member-checks.js'
import {
  allowedDecisionPosition,
  isInsideTypeQuery,
  isPlainNamespaceMemberObject,
  workflowTypeNameOf,
} from './decision-policy.js'
import {
  calleeText,
  directHopFix,
  isDecideFnOrigin,
  isExpressionNode,
  isExternalUnresolved,
  opaqueDetail,
} from './decision-syntax.js'

const refuseOpaque = (context: DecisionUseContext, node: Node, origin: Origin, shape: string): void => {
  context.report(
    node,
    'opaque-hop',
    `cannot tell whether ${shape} is a decision: ${opaqueDetail(origin)}`,
    directHopFix,
  )
}

const opaqueReferenceRelevant = (context: DecisionUseContext, identifier: Node, origin: Origin): boolean => {
  if (origin.kind !== 'opaque' || !origin.detail.startsWith('rest destructuring keeps ')) return true
  const declaration = context.model.declaringNodeOf(identifier)
  if (declaration?.type !== 'VariableDeclarator' || declaration.init === null) return true
  const base = context.model.originOfExpression(declaration.init)
  return base.kind !== 'declaration' || context.isDecisionBase(base)
}

const isOpaqueReferenceCandidate = (context: DecisionUseContext, node: Node): boolean => {
  const top = context.climbParens(node)
  const parent = context.parentOf(top)
  if (parent === undefined) return false
  if (parent.type === 'CallExpression' || parent.type === 'NewExpression') {
    return parent.callee === top || parent.arguments.some((argument) => argument === top)
  }
  if (parent.type === 'VariableDeclarator') return parent.init === top
  if (parent.type === 'ReturnStatement') return parent.argument === top
  if (parent.type === 'ArrowFunctionExpression') return parent.body === top
  if (parent.type === 'Property') return parent.value === top
  if (parent.type === 'ArrayExpression') return true
  if (parent.type === 'PropertyDefinition') return parent.value === top
  if (parent.type === 'AssignmentPattern') return parent.right === top
  if (parent.type === 'ExportDefaultDeclaration') return parent.declaration === top
  if (parent.type === 'YieldExpression') return parent.argument === top
  return parent.type === 'SpreadElement'
}

export const handleIdentifier = (context: DecisionUseContext, identifier: Node): void => {
  if (!isExpressionNode(identifier) || identifier.type !== 'Identifier') return
  const workflowTypeName = workflowTypeNameOf(context, identifier)
  if (workflowTypeName !== null && !context.effectMachinePackage) {
    context.report(
      identifier,
      'decision-call',
      `\`${workflowTypeName}\` is a workflow type that cannot be named in an annotation outside \`@systemfsoftware/effect-machine\``,
      'use the decision value returned by `Workflow.make(...)` instead of naming its type',
    )
    return
  }
  if (context.model.bindingOf(identifier) === null) return
  if (isInsideTypeQuery(context, identifier)) return
  const origin = context.model.originOfExpression(identifier)
  if (origin.kind === 'module-namespace') {
    if (!isPlainNamespaceMemberObject(context, identifier) && context.namespaceHoldsDecision(origin.file)) {
      context.report(
        identifier,
        'opaque-hop',
        `module namespace \`${identifier.name}\` holds a decision and is used as a value`,
        `import the decision directly from the module that defines it, or access one as a plain \`${identifier.name}.<name>\` member`,
      )
      return
    }
  }
  if (context.isDecisionBase(origin)) {
    if (!allowedDecisionPosition(context, identifier)) refuseDecisionValue(context, identifier, origin)
    return
  }
  if (isDecideFnOrigin(origin)) {
    handleDecideReference(context, identifier)
    return
  }
  if (origin.kind === 'opaque' || origin.kind === 'unresolved') {
    if (isExternalUnresolved(origin)) return
    if (!opaqueReferenceRelevant(context, identifier, origin)) return
    if (!isOpaqueReferenceCandidate(context, identifier)) return
    const call = context.callCalleeOf(identifier)
    const shape = call === undefined ? 'this reference' : `this call \`${calleeText(call.callee)}(...)\``
    refuseOpaque(context, identifier, origin, shape)
  }
}

export const handleImportExpression = (context: DecisionUseContext, node: ImportExpression): void => {
  const source = node.source
  const specifier = staticStringValue(source)
  if (specifier === null) {
    context.report(
      node,
      'opaque-hop',
      'dynamic import with a non-literal specifier cannot be checked for decisions',
      'import the module with a string literal specifier so the decision it may export can be followed',
    )
    return
  }
  const origin = context.model.originOfExpression(node)
  if ((origin.kind === 'unresolved' || origin.kind === 'opaque') && !isExternalUnresolved(origin)) {
    context.report(
      node,
      'opaque-hop',
      `cannot follow dynamic import \`${specifier}\` for decisions: ${opaqueDetail(origin)}`,
      'import a module that exists and exports the decision directly',
    )
  }
}

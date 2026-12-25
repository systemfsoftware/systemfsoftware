import type { ImportExpression, Node } from 'oxc-parser'
import { staticStringValue } from '../ast.js'
import type { DecisionUseContext } from './decision-context.js'
import { handleDecideReference, refuseDecisionValue } from './decision-member-checks.js'
import {
  allowedDecisionPosition,
  isInsideTypeQuery,
  isPlainNamespaceMemberObject,
  workflowTypeNameOf,
} from './decision-policy.js'
import { isDecideFnOrigin, isExpressionNode, isExternalUnresolved, opaqueDetail } from './decision-syntax.js'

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

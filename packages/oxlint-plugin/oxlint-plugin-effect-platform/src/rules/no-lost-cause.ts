import { defineRule } from '@oxlint/plugins'
import type { ESTree } from '@oxlint/plugins'
import type { IdentifierNode } from './scope.js'

import {
  callbackAnswersWithConstant,
  callbackBindingStatus,
  containsReportingCall,
  functionNodesOfCall,
  isExemptErrorSource,
  isInSourceTest,
  originPathOf,
  unwrapExpression,
  variableOfBinding,
} from './error-propagation-origin.js'
import type { GetScope } from './error-propagation-origin.js'
import {
  ERROR_LINE_QUESTION,
  LOST_CAUSE_CALLBACK_EXPORTS,
  LOST_CAUSE_SWALLOW_EXPORTS,
  metaNoLostCause,
} from './error-propagation.config.js'

const originLabel = (path: string): string => path.replaceAll('/', '.')

const callbackTypedCall =
  "keep the cause with Failure.wrap(operation, (error) => new <PortError>({ cause: error })), use Failure.bestEffort('operation')(effect) or Failure.bestEffortOr('operation', fallback)(effect) for acceptable loss, or decide one named error with Effect.catchTag(\"NamedError\", (error) => ...)"

const memberNameOf = (node: ESTree.MemberExpression): string | null => {
  if (node.computed) {
    if (node.property.type !== 'Literal') return null
    return typeof node.property.value === 'string' ? node.property.value : null
  }
  return node.property.type === 'Identifier' ? node.property.name : null
}

const pipeCallOf = (node: ESTree.Node, getScope: GetScope): ESTree.CallExpression | null => {
  const parent = node.parent
  if (parent === null || parent.type !== 'CallExpression') return null
  if (!parent.arguments.some((argument) => argument === node)) return null
  const callee = unwrapExpression(parent.callee)
  if (callee.type === 'MemberExpression' && memberNameOf(callee) === 'pipe') return parent
  const path = originPathOf(callee, getScope)
  return path === 'pipe' || path === 'Function/pipe' ? parent : null
}

const swallowTypedCall = (path: string): string => {
  if (path === 'Effect/ignore') {
    return "use Failure.bestEffort('operation')(effect) for acceptable loss, or Failure.wrap(operation, (error) => new <PortError>({ cause: error })) to keep the cause"
  }
  return "use Failure.bestEffortOr('operation', fallback)(effect) for acceptable loss, or Failure.wrap(operation, (error) => new <PortError>({ cause: error })) to keep the cause"
}

export const noLostCause = defineRule({
  meta: metaNoLostCause,
  create(context) {
    if (isExemptErrorSource(context.filename)) return {}
    const getScope: GetScope = (node) => context.sourceCode.getScope(node)
    const reported = new WeakSet<ESTree.Node>()

    const report = (node: ESTree.Node, found: string, typedCall: string): void => {
      if (reported.has(node)) return
      reported.add(node)
      context.report({
        node,
        messageId: 'lostCause',
        data: { found, question: ERROR_LINE_QUESTION, typedCall },
      })
    }

    const isReferencedAlias = (node: ESTree.Node): boolean => {
      const parent = node.parent
      if (parent === null || parent.type !== 'VariableDeclarator' || parent.init !== node) return false
      if (parent.id.type !== 'Identifier') return false
      const variable = variableOfBinding(parent.id, getScope)
      if (variable === null) return false
      return variable.references.some((reference) => reference.identifier !== parent.id)
    }

    const optionIsReported = (node: ESTree.Node): boolean => {
      if (containsReportingCall(node, getScope)) return true
      const pipe = pipeCallOf(node, getScope)
      return pipe !== null && containsReportingCall(pipe, getScope)
    }

    const reportForgottenOption = (node: ESTree.Node): void => {
      report(
        node,
        'Effect.option',
        "report the failure with Effect.tapError((error) => ErrorReporter.report(Cause.fail(error))) before Effect.option, or use Failure.bestEffort('operation')(effect) for acceptable loss",
      )
    }

    return {
      CallExpression(node: ESTree.CallExpression) {
        if (isInSourceTest(node)) return
        const path = originPathOf(node.callee, getScope)
        if (path === null) return
        const callee = unwrapExpression(node.callee)

        if (LOST_CAUSE_CALLBACK_EXPORTS.has(path)) {
          const label = originLabel(path)
          for (const fn of functionNodesOfCall(node)) {
            if (
              fn.type !== 'ArrowFunctionExpression' && fn.type !== 'FunctionExpression' &&
              fn.type !== 'FunctionDeclaration'
            ) continue
            const status = callbackBindingStatus(fn, getScope)
            if (status === 'no-parameter') {
              report(fn, `${label} callback has no parameter`, callbackTypedCall)
              continue
            }
            if (status === 'unused') {
              report(fn, `${label} callback never uses its parameter`, callbackTypedCall)
              continue
            }
            if (path.startsWith('Effect/catch') && callbackAnswersWithConstant(fn, getScope)) {
              report(fn, `${label} callback answers with a constant`, callbackTypedCall)
            }
          }
          return
        }

        if (!LOST_CAUSE_SWALLOW_EXPORTS.has(path)) return
        reported.add(callee)
        if (path === 'Effect/ignore' || path === 'Effect/orElseSucceed') {
          report(node, originLabel(path), swallowTypedCall(path))
          return
        }
        if (path === 'Effect/option') {
          const reports = node.arguments.some((argument) =>
            argument.type !== 'SpreadElement' && containsReportingCall(argument, getScope)
          )
          if (!reports) {
            report(
              node,
              'Effect.option',
              "report the failure with Effect.tapError((error) => ErrorReporter.report(Cause.fail(error))) before Effect.option, or use Failure.bestEffort('operation')(effect) for acceptable loss",
            )
          }
        }
      },
      MemberExpression(node: ESTree.MemberExpression) {
        if (reported.has(node) || isInSourceTest(node) || isReferencedAlias(node)) return
        const path = originPathOf(node, getScope)
        if (path === null || !LOST_CAUSE_SWALLOW_EXPORTS.has(path)) return
        if (path === 'Effect/option') {
          if (!optionIsReported(node)) reportForgottenOption(node)
          return
        }
        report(node, originLabel(path), swallowTypedCall(path))
      },
      Identifier(node: IdentifierNode) {
        if (reported.has(node) || isInSourceTest(node) || isReferencedAlias(node)) return
        const path = originPathOf(node, getScope)
        if (path === null || !LOST_CAUSE_SWALLOW_EXPORTS.has(path)) return
        if (path === 'Effect/option') {
          if (!optionIsReported(node)) reportForgottenOption(node)
          return
        }
        report(node, originLabel(path), swallowTypedCall(path))
      },
    }
  },
})

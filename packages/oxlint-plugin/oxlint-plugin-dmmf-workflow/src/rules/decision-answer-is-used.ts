import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { originFinalMember, originFirstMember, resolveImportOrigin } from '@systemfsoftware/oxlint-import-origin'
import { MACHINE_IMPORT_NAME, WORKFLOW_SOURCE } from '@systemfsoftware/oxlint-make-boundary'
import { ACTUAL, EXPECTED, FIX, meta } from './decision-answer-is-used.config.js'
import { isTestFile } from './workflow-match-exhaustive.config.js'

const askedOf = (node: ESTree.Node, context: Context): string | null => {
  if (node.type === 'UnaryExpression' && node.operator === 'void') return askedOf(node.argument, context)
  if (node.type !== 'CallExpression' || node.callee.type !== 'MemberExpression') return null
  const { property } = node.callee
  if (property.type === 'Identifier' && property.name === 'decide') return 'a discarded decision'
  const origin = resolveImportOrigin(node.callee, context.sourceCode.getScope)
  return origin?.source === WORKFLOW_SOURCE && originFirstMember(origin) === MACHINE_IMPORT_NAME &&
      originFinalMember(origin) === 'run'
    ? 'a Machine.run that nothing runs'
    : null
}

export const decisionAnswerIsUsed = defineRule({
  meta,
  create(context: Context) {
    if (isTestFile(context.filename)) return {}
    return {
      ExpressionStatement(node: ESTree.ExpressionStatement) {
        const name = askedOf(node.expression, context)
        if (name === null) return
        context.report({ node, messageId: 'discarded', data: { name, expected: EXPECTED, actual: ACTUAL, fix: FIX } })
      },
    }
  },
})

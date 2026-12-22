import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { effectModulePath, originFinalMember, resolveImportOrigin } from '@systemfsoftware/oxlint-import-origin'
import { collectMakeBoundaries, walkNodes } from '@systemfsoftware/oxlint-make-boundary'
import { ACTUAL, CATCH_ALL_MATCHERS, EXPECTED, FIX, meta } from './machine-decide-names-every-case.config.js'
import { reachableCode } from './ReferenceClassification.js'
import { isTestFile } from './workflow-match-exhaustive.config.js'

const catchAllOf = (node: ESTree.Node, context: Context): string | null => {
  if (node.type === 'SwitchCase') return node.test === null ? 'a default case' : null
  if (node.type !== 'MemberExpression') return null
  const origin = resolveImportOrigin(node, context.sourceCode.getScope)
  if (origin === null || effectModulePath(origin.source, origin.importedName) !== 'Match') return null
  const member = originFinalMember(origin)
  return member !== null && CATCH_ALL_MATCHERS.has(member) ? `Match.${member}` : null
}

export const machineDecideNamesEveryCase = defineRule({
  meta,
  create(context: Context) {
    if (isTestFile(context.filename)) return {}
    return {
      Program() {
        const reported = new Set<ESTree.Node>()
        for (const { taker, resolvedBody } of collectMakeBoundaries(context)) {
          if (taker !== 'Machine.run' || resolvedBody === null) continue
          for (const code of reachableCode(resolvedBody, context)) {
            walkNodes(code, context.sourceCode.visitorKeys, (node) => {
              const name = catchAllOf(node, context)
              if (name === null || reported.has(node)) return
              reported.add(node)
              context.report({
                node,
                messageId: 'catchAll',
                data: { name, expected: EXPECTED, actual: ACTUAL, fix: FIX },
              })
            })
          }
        }
      },
    }
  },
})

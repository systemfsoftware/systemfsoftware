import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { isImportMetaVitestTest, isInsideConsequent } from '@systemfsoftware/oxlint-import-origin'
import { collectMakeBoundaries } from '@systemfsoftware/oxlint-make-boundary'
import { type DecisionRefusalId, makeDecisionChecker } from './DecisionOutcomes.js'
import { meta } from './workflow-decides-something.config.js'
import { isTestFile } from './workflow-match-exhaustive.config.js'

export type MessageIds = DecisionRefusalId

const inInSourceTest = (node: ESTree.Node): boolean => {
  for (let cur = node.parent ?? null; cur !== null; cur = cur.parent ?? null) {
    if (cur.type === 'IfStatement' && isImportMetaVitestTest(cur.test) && isInsideConsequent(node, cur.consequent)) {
      return true
    }
  }
  return false
}

export const workflowDecidesSomething = defineRule({
  meta,
  create(context: Context) {
    if (isTestFile(context.filename)) return {}
    return {
      Program() {
        const check = makeDecisionChecker(context)
        for (const b of collectMakeBoundaries(context)) {
          if (inInSourceTest(b.makeCall)) continue
          const found = check(b)
          if (found !== undefined) {
            context.report({ node: b.makeCall, messageId: found.id, data: { outcomes: found.outcomes } })
          }
        }
      },
    }
  },
})

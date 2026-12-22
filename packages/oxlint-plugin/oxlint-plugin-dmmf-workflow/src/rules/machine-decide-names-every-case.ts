import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { effectModulePath, originFinalMember, resolveImportOrigin } from '@systemfsoftware/oxlint-import-origin'
import { walkNodes } from '@systemfsoftware/oxlint-make-boundary'
import { ACTUAL, CATCH_ALL_MATCHERS, EXPECTED, FIX, meta } from './machine-decide-names-every-case.config.js'
import {
  handlerNodeOf,
  machineStateMemberOf,
  machineStateOptionsOf,
  namedPropertyValue,
  objectExpressionOf,
  propertyValuesOf,
} from './MachineStateOptions.js'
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

        const scanRoot = (root: ESTree.Node): void => {
          for (const code of reachableCode(root, context)) {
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

        walkNodes(context.sourceCode.ast, context.sourceCode.visitorKeys, (node) => {
          if (node.type !== 'CallExpression') return
          const member = machineStateMemberOf(node.callee, context)
          if (member === null) return
          const optionsObject = machineStateOptionsOf(node, context)
          if (optionsObject === null) return
          if (member === 'work') {
            const decide = namedPropertyValue(optionsObject, 'decide', context)
            const decideObject = decide === null ? null : objectExpressionOf(decide, context, new Set())
            const command = decideObject === null ? null : namedPropertyValue(decideObject, 'command', context)
            if (command !== null) {
              const root = handlerNodeOf(command, context, new Set())
              if (root !== null) scanRoot(root)
            }
          }
          const on = namedPropertyValue(optionsObject, 'on', context)
          if (on === null) return
          const handlersObject = objectExpressionOf(on, context, new Set())
          if (handlersObject === null) return
          for (const handler of propertyValuesOf(handlersObject, context, new Set())) {
            const root = handlerNodeOf(handler, context, new Set())
            if (root !== null) scanRoot(root)
          }
        })
      },
    }
  },
})

import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { effectModulePath, originFinalMember, resolveImportOrigin } from '@systemfsoftware/oxlint-import-origin'
import * as Config from './work-belongs-to-ports.config.js'
import { isTestFile } from './workflow-match-exhaustive.config.js'

export type MessageIds = 'startedByHand' | 'workOutsideAPort' | 'choiceInsideAPort' | 'serviceHiddenInARead'

interface EffectMember {
  readonly module: string
  readonly member: string
}

const effectMemberOf = (node: ESTree.Node, context: Context): EffectMember | null => {
  const origin = resolveImportOrigin(node, context.sourceCode.getScope)
  if (origin === null) return null
  const module = effectModulePath(origin.source, origin.importedName)
  const member = originFinalMember(origin)
  return module === null || member === null ? null : { module, member }
}

const calledMemberOf = (call: ESTree.CallExpression): string | null =>
  call.callee.type === 'MemberExpression' && call.callee.property.type === 'Identifier'
    ? call.callee.property.name
    : null

type Place = 'read' | 'write' | 'layer' | 'program'

/** The nearest layer whose arguments hold this node. */
const placeOf = (node: ESTree.Node, context: Context): Place => {
  for (let inner = node, outer = node.parent; outer !== null; inner = outer, outer = outer.parent) {
    if (outer.type !== 'CallExpression' || outer.callee === inner) continue
    const called = calledMemberOf(outer)
    if (called === 'readLayer') return 'read'
    if (called === 'writeLayer') return 'write'
    if (effectMemberOf(outer.callee, context)?.module === 'Layer') return 'layer'
  }
  return 'program'
}

const mayWork = (place: Place): boolean => place === 'write' || place === 'layer'

const isPort = (place: Place): boolean => place === 'write' || place === 'read'

export const workBelongsToPorts = defineRule({
  meta: Config.meta,
  create(context: Context) {
    if (isTestFile(context.filename)) return {}

    const reportWork = (node: ESTree.Node, name: string): void => {
      if (mayWork(placeOf(node, context))) return
      context.report({
        node,
        messageId: 'workOutsideAPort',
        data: { name, expected: Config.WORK_EXPECTED, actual: Config.WORK_ACTUAL, fix: Config.WORK_FIX },
      })
    }

    const reportChoice = (node: ESTree.Node, name: string): void => {
      if (!isPort(placeOf(node, context))) return
      context.report({
        node,
        messageId: 'choiceInsideAPort',
        data: { name, expected: Config.CHOICE_EXPECTED, actual: Config.CHOICE_ACTUAL, fix: Config.CHOICE_FIX },
      })
    }

    const reportSupply = (node: ESTree.Node, name: string): void => {
      if (placeOf(node, context) !== 'read') return
      context.report({
        node,
        messageId: 'serviceHiddenInARead',
        data: { name, expected: Config.SUPPLY_EXPECTED, actual: Config.SUPPLY_ACTUAL, fix: Config.SUPPLY_FIX },
      })
    }

    const checkChoice = (node: ESTree.Node): void => reportChoice(node, Config.CHOOSING_SYNTAX[node.type] ?? node.type)

    return {
      IfStatement: checkChoice,
      ConditionalExpression: checkChoice,
      SwitchStatement: checkChoice,
      LogicalExpression: checkChoice,
      CallExpression(node: ESTree.CallExpression) {
        const callee = node.callee
        if (callee.type === 'Identifier' && Config.WORK_GLOBALS.has(callee.name)) reportWork(node, callee.name)
      },
      MemberExpression(node: ESTree.MemberExpression) {
        const found = effectMemberOf(node, context)
        if (found === null) return
        const name = `${found.module}.${found.member}`
        if (Config.CHOOSING_MEMBERS[found.module]?.has(found.member) === true) reportChoice(node, name)
        if (found.module !== 'Effect') return
        if (Config.WORK_MEMBERS.has(found.member)) reportWork(node, name)
        if (Config.SUPPLYING_MEMBERS.has(found.member)) reportSupply(node, name)
        if (!Config.RUNNER.test(found.member)) return
        context.report({
          node,
          messageId: 'startedByHand',
          data: { name, expected: Config.RUN_EXPECTED, actual: Config.RUN_ACTUAL, fix: Config.RUN_FIX },
        })
      },
    }
  },
})

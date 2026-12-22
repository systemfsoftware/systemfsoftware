import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { effectModulePath, originFinalMember, resolveImportOrigin } from '@systemfsoftware/oxlint-import-origin'
import { walkNodes } from '@systemfsoftware/oxlint-make-boundary'
import { isGlobalUse, reachableCode, variableOf } from './ReferenceClassification.js'
import * as Config from './work-belongs-to-ports.config.js'
import { isTestFile } from './workflow-match-exhaustive.config.js'

export type MessageIds =
  | 'startedByHand'
  | 'workOutsideAPort'
  | 'choiceInsideAPort'
  | 'serviceHiddenInARead'
  | 'portOutOfSight'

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

type Place = 'read' | 'write' | 'layer'

const PORT_LAYERS: Readonly<Record<string, Place>> = { readLayer: 'read', writeLayer: 'write' }

/** What a call's arguments are for: a port's layer, a service's layer, or neither. */
const placeMadeBy = (call: ESTree.CallExpression, context: Context): Place | null => {
  const { callee } = call
  if (callee.type === 'MemberExpression' && callee.property.type === 'Identifier') {
    const port = PORT_LAYERS[callee.property.name]
    if (port !== undefined) return port
  }
  return effectMemberOf(callee, context)?.module === 'Layer' ? 'layer' : null
}

const STRICTEST_FIRST: ReadonlyArray<Place> = ['read', 'write', 'layer']

const stricter = (left: Place | undefined, right: Place): Place =>
  left === undefined || STRICTEST_FIRST.indexOf(right) < STRICTEST_FIRST.indexOf(left) ? right : left

type Places = ReadonlyMap<ESTree.Node, Place>

/** The arguments of every layer in the file, with the same-file code they use, each marked with its strictest place. */
const placesIn = (context: Context): Places => {
  const places = new Map<ESTree.Node, Place>()
  walkNodes(context.sourceCode.ast, context.sourceCode.visitorKeys, (node) => {
    if (node.type !== 'CallExpression') return
    const place = placeMadeBy(node, context)
    if (place === null) return
    for (const argument of node.arguments) {
      for (const code of reachableCode(argument, context)) places.set(code, stricter(places.get(code), place))
    }
  })
  return places
}

/** The place of the nearest marked code that holds this node; `null` is the program itself. */
const placeOf = (node: ESTree.Node, places: Places): Place | null => {
  for (let at: ESTree.Node | null = node; at !== null; at = at.parent) {
    const place = places.get(at)
    if (place !== undefined) return place
  }
  return null
}

const isImported = (node: ESTree.Node, context: Context): boolean =>
  resolveImportOrigin(node, context.sourceCode.getScope) !== null

/** A name that is read here, not one that is declared, imported or used as a property key. */
const isUseOfAName = (node: ESTree.Node, context: Context): boolean => {
  if (node.type !== 'Identifier') return false
  const definition = variableOf(node, context.sourceCode.getScope)?.defs[0]
  if (definition === undefined) return false
  // An alias of `Effect.x` was already reported where it was made.
  return !(definition.type === 'Variable' && definition.node.type === 'VariableDeclarator' &&
    definition.node.id.type === 'Identifier')
}

export const workBelongsToPorts = defineRule({
  meta: Config.meta,
  create(context: Context) {
    if (isTestFile(context.filename)) return {}
    let places: Places = new Map()

    const reportWork = (node: ESTree.Node, name: string): void => {
      const place = placeOf(node, places)
      if (place === 'write' || place === 'layer') return
      context.report({
        node,
        messageId: 'workOutsideAPort',
        data: { name, expected: Config.WORK_EXPECTED, actual: Config.WORK_ACTUAL, fix: Config.WORK_FIX },
      })
    }

    const reportChoice = (node: ESTree.Node, name: string): void => {
      const place = placeOf(node, places)
      if (place !== 'write' && place !== 'read') return
      context.report({
        node,
        messageId: 'choiceInsideAPort',
        data: { name, expected: Config.CHOICE_EXPECTED, actual: Config.CHOICE_ACTUAL, fix: Config.CHOICE_FIX },
      })
    }

    const reportSupply = (node: ESTree.Node, name: string): void => {
      if (placeOf(node, places) !== 'read') return
      context.report({
        node,
        messageId: 'serviceHiddenInARead',
        data: { name, expected: Config.SUPPLY_EXPECTED, actual: Config.SUPPLY_ACTUAL, fix: Config.SUPPLY_FIX },
      })
    }

    const checkMember = (node: ESTree.Node): void => {
      const found = effectMemberOf(node, context)
      if (found === null) return
      const { member, module } = found
      const name = `${module}.${member}`
      if (Config.CHOOSING_MEMBERS[module]?.has(member) === true) reportChoice(node, name)
      if (Config.WORK_MEMBERS[module]?.has(member) === true) reportWork(node, name)
      if (module !== 'Effect') return
      if (Config.SUPPLYING_MEMBERS.has(member)) reportSupply(node, name)
      if (!Config.RUNNER.test(member)) return
      context.report({
        node,
        messageId: 'startedByHand',
        data: { name, expected: Config.RUN_EXPECTED, actual: Config.RUN_ACTUAL, fix: Config.RUN_FIX },
      })
    }

    const checkChoice = (node: ESTree.Node): void => reportChoice(node, Config.CHOOSING_SYNTAX[node.type] ?? node.type)

    return {
      Program() {
        places = placesIn(context)
      },
      IfStatement: checkChoice,
      ConditionalExpression: checkChoice,
      SwitchStatement: checkChoice,
      LogicalExpression: checkChoice,
      CallExpression(node: ESTree.CallExpression) {
        const { callee } = node
        if (callee.type !== 'MemberExpression' || callee.property.type !== 'Identifier') return
        if (PORT_LAYERS[callee.property.name] === undefined) return
        const [perform] = node.arguments
        if (perform === undefined || !isImported(perform, context)) return
        context.report({
          node: perform,
          messageId: 'portOutOfSight',
          data: {
            name: `an imported function in ${callee.property.name}`,
            expected: Config.SIGHT_EXPECTED,
            actual: Config.SIGHT_ACTUAL,
            fix: Config.SIGHT_FIX,
          },
        })
      },
      MemberExpression(node: ESTree.MemberExpression) {
        const { object, property } = node
        if (
          object.type === 'Identifier' && Config.GLOBAL_OBJECTS.has(object.name) && property.type === 'Identifier' &&
          Config.WORK_GLOBALS.has(property.name)
        ) reportWork(node, property.name)
        checkMember(node)
      },
      Identifier(node: ESTree.Node) {
        if (node.type !== 'Identifier') return
        if (isUseOfAName(node, context)) return checkMember(node)
        if (Config.WORK_GLOBALS.has(node.name) && isGlobalUse(node, context.sourceCode.getScope)) {
          reportWork(node, node.name)
        }
      },
    }
  },
})

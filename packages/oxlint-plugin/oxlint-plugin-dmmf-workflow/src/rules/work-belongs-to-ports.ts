import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import {
  effectModulePath,
  originFinalMember,
  originFirstMember,
  resolveImportOrigin,
} from '@systemfsoftware/oxlint-import-origin'
import { MACHINE_IMPORT_NAME, walkNodes, WORKFLOW_SOURCE } from '@systemfsoftware/oxlint-make-boundary'
import {
  handlerNodeOf,
  machineStateMemberOf,
  machineStateOptionsOf,
  namedPropertyValue,
} from './MachineStateOptions.js'
import { isGlobalUse, reachableCode, variableOf } from './ReferenceClassification.js'
import * as Config from './work-belongs-to-ports.config.js'
import { isTestFile } from './workflow-match-exhaustive.config.js'

export type MessageIds = 'startedByHand' | 'workOutsideAService'

interface EffectMember {
  readonly module: string
  readonly member: string
}

interface ExpressionWrapper {
  readonly expression: ESTree.Node
}

interface PropertyLike {
  readonly computed: boolean
  readonly key: ESTree.Node
}

const TS_EXPRESSION_WRAPPERS: Readonly<Record<string, true>> = {
  TSAsExpression: true,
  TSSatisfiesExpression: true,
  TSNonNullExpression: true,
  TSTypeAssertion: true,
  TSInstantiationExpression: true,
}

const isWalkable = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

const isNodeLike = (value: unknown): value is ESTree.Node => isWalkable(value) && typeof value['type'] === 'string'

const isExpressionWrapper = (value: unknown): value is ExpressionWrapper & ESTree.Node =>
  isWalkable(value) && typeof value['type'] === 'string' && TS_EXPRESSION_WRAPPERS[value['type']] === true &&
  isNodeLike(value['expression'])

const unwrapExpression = (node: ESTree.Node): ESTree.Node => {
  let current: ESTree.Node = node
  while (isExpressionWrapper(current)) current = current.expression
  return current
}

const staticMemberName = (node: ESTree.MemberExpression): string | null => {
  if (!node.computed && node.property.type === 'Identifier') return node.property.name
  return node.property.type === 'Literal' && typeof node.property.value === 'string' ? node.property.value : null
}

const propertyKeyName = (property: PropertyLike): string | null => {
  const key = property.key
  if (!property.computed && key.type === 'Identifier') return key.name
  if (key.type === 'Literal' && typeof key.value === 'string') return key.value
  return null
}

const effectMemberOf = (node: ESTree.Node, context: Context): EffectMember | null => {
  const origin = resolveImportOrigin(node, context.sourceCode.getScope)
  if (origin === null) return null
  const module = effectModulePath(origin.source, origin.importedName)
  const member = originFinalMember(origin)
  return module === null || member === null ? null : { module, member }
}

const isMachineServiceOrigin = (node: ESTree.Node, context: Context): boolean => {
  const origin = resolveImportOrigin(node, context.sourceCode.getScope)
  if (origin === null || origin.source !== WORKFLOW_SOURCE) return false
  const first = originFirstMember(origin)
  const last = originFinalMember(origin)
  return first === MACHINE_IMPORT_NAME && last === 'Service'
}

/** `Machine.Service<...>()('id')` is a call chain whose base is the Machine.Service member. */
const isMachineServiceClassExpression = (node: ESTree.Node, context: Context): boolean => {
  const current = unwrapExpression(node)
  if (current.type === 'CallExpression') return isMachineServiceClassExpression(current.callee, context)
  return isMachineServiceOrigin(current, context)
}

const serviceClassNodesIn = (context: Context): ReadonlySet<ESTree.Node> => {
  const classes = new Set<ESTree.Node>()
  walkNodes(context.sourceCode.ast, context.sourceCode.visitorKeys, (node) => {
    if (node.type !== 'ClassDeclaration' && node.type !== 'ClassExpression') return
    const superClass = node.superClass
    if (superClass === null || superClass === undefined) return
    if (isMachineServiceClassExpression(superClass, context)) classes.add(node)
  })
  return classes
}

const layerCallObject = (call: ESTree.CallExpression): ESTree.Node | null => {
  const callee = unwrapExpression(call.callee)
  if (callee.type !== 'MemberExpression') return null
  return staticMemberName(callee) === 'layer' ? callee.object : null
}

const isSameFileServiceClass = (
  object: ESTree.Node,
  classes: ReadonlySet<ESTree.Node>,
  context: Context,
  seen: ReadonlySet<ESTree.Node> = new Set(),
): boolean => {
  const current = unwrapExpression(object)
  if (seen.has(current)) return false
  if (current.type !== 'Identifier') return false
  const variable = variableOf(current, context.sourceCode.getScope)
  if (variable === null) return false
  const nextSeen = new Set(seen).add(current)
  return variable.defs.some((definition) => {
    if (definition.type === 'ClassName') return classes.has(definition.node)
    if (definition.type !== 'Variable') return false
    const declarator = definition.node
    if (declarator.type !== 'VariableDeclarator' || declarator.init === null) return false
    const init = unwrapExpression(declarator.init)
    return classes.has(init) || isSameFileServiceClass(init, classes, context, nextSeen)
  })
}

type Variable = NonNullable<ReturnType<typeof variableOf>>
type Parents = ReadonlyMap<ESTree.Node, ESTree.Node>

const parentNodesIn = (context: Context): Parents => {
  const parents = new Map<ESTree.Node, ESTree.Node>()
  const step = (value: unknown, parent: ESTree.Node | null): void => {
    if (!isNodeLike(value)) return
    if (parent !== null) parents.set(value, parent)
    if (!isWalkable(value)) return
    for (const key of context.sourceCode.visitorKeys[value.type] ?? []) {
      const child = value[key]
      if (Array.isArray(child)) {
        for (const entry of child) step(entry, value)
      } else {
        step(child, value)
      }
    }
  }
  step(context.sourceCode.ast, null)
  return parents
}

const isDefinitionName = (node: ESTree.Node, variable: Variable): boolean =>
  variable.defs.some((definition) => {
    const defNode = definition.node
    if (defNode.type === 'VariableDeclarator') return defNode.id === node
    if (
      defNode.type === 'ImportSpecifier' ||
      defNode.type === 'ImportDefaultSpecifier' ||
      defNode.type === 'ImportNamespaceSpecifier'
    ) {
      return defNode.local === node
    }
    if (
      defNode.type === 'FunctionDeclaration' ||
      defNode.type === 'FunctionExpression' ||
      defNode.type === 'ClassDeclaration' ||
      defNode.type === 'ClassExpression'
    ) {
      return defNode.id === node
    }
    return defNode === node
  })

const referencesByVariable = (context: Context): ReadonlyMap<Variable, ReadonlyArray<ESTree.Node>> => {
  const references = new Map<Variable, ESTree.Node[]>()
  walkNodes(context.sourceCode.ast, context.sourceCode.visitorKeys, (node) => {
    if (node.type !== 'Identifier') return
    const variable = variableOf(node, context.sourceCode.getScope)
    if (variable === null || isDefinitionName(node, variable)) return
    const found = references.get(variable)
    if (found === undefined) references.set(variable, [node])
    else found.push(node)
  })
  return references
}

const isExportedVariable = (variable: Variable, parents: Parents): boolean =>
  variable.defs.some((definition) => {
    const node = definition.node
    if (definition.type === 'Variable') {
      const declaration = node.type === 'VariableDeclarator' ? parents.get(node) : undefined
      return declaration?.type === 'VariableDeclaration' &&
        (parents.get(declaration)?.type === 'ExportNamedDeclaration' ||
          parents.get(declaration)?.type === 'ExportDefaultDeclaration')
    }
    const parent = parents.get(node)
    return definition.type === 'FunctionName' || definition.type === 'ClassName'
      ? parent?.type === 'ExportNamedDeclaration' || parent?.type === 'ExportDefaultDeclaration'
      : false
  })

const exportedVariablesIn = (
  context: Context,
  references: ReadonlyMap<Variable, ReadonlyArray<ESTree.Node>>,
  parents: Parents,
): ReadonlySet<Variable> => {
  const exported = new Set<Variable>()
  for (const variable of references.keys()) {
    if (isExportedVariable(variable, parents)) exported.add(variable)
  }
  walkNodes(context.sourceCode.ast, context.sourceCode.visitorKeys, (node) => {
    if (node.type === 'ExportNamedDeclaration') {
      for (const specifier of node.specifiers) {
        if (specifier.type !== 'ExportSpecifier' || specifier.local.type !== 'Identifier') continue
        const variable = variableOf(specifier.local, context.sourceCode.getScope)
        if (variable !== null) exported.add(variable)
      }
      return
    }
    if (node.type === 'ExportDefaultDeclaration' && node.declaration.type === 'Identifier') {
      const variable = variableOf(node.declaration, context.sourceCode.getScope)
      if (variable !== null) exported.add(variable)
    }
  })
  return exported
}

const helperRootsOf = (variable: Variable): ReadonlyArray<ESTree.Node> => {
  const roots: ESTree.Node[] = []
  for (const definition of variable.defs) {
    const node = definition.node
    if (definition.type === 'Variable') {
      if (node.type === 'VariableDeclarator' && node.init !== null) roots.push(node.init)
    } else if (definition.type === 'FunctionName' || definition.type === 'ClassName') {
      roots.push(node)
    }
  }
  return roots
}

const isInsideAllowedPlace = (node: ESTree.Node, places: ReadonlySet<ESTree.Node>, parents: Parents): boolean => {
  let at: ESTree.Node | undefined = node
  while (at !== undefined) {
    if (places.has(at)) return true
    at = parents.get(at)
  }
  return false
}

/** The `run` body of every `Machine.work` in the file, plus the same-file functions and constants it reaches. */
const runPlacesIn = (context: Context): ReadonlySet<ESTree.Node> => {
  const places = new Set<ESTree.Node>()
  walkNodes(context.sourceCode.ast, context.sourceCode.visitorKeys, (node) => {
    if (node.type !== 'CallExpression' || machineStateMemberOf(node.callee, context) !== 'work') return
    const options = machineStateOptionsOf(node, context)
    if (options === null) return
    const run = namedPropertyValue(options, 'run', context)
    if (run === null) return
    const root = handlerNodeOf(run, context, new Set())
    if (root === null) return
    for (const code of reachableCode(root, context)) places.add(code)
  })
  return places
}

/** Code owned by a same-file Machine.Service layer: its inline implementation and the private helpers only it reaches. */
const allowedPlacesIn = (
  context: Context,
  classes: ReadonlySet<ESTree.Node>,
  parents: Parents,
): ReadonlySet<ESTree.Node> => {
  const places = new Set<ESTree.Node>()
  walkNodes(context.sourceCode.ast, context.sourceCode.visitorKeys, (node) => {
    if (node.type !== 'CallExpression') return
    const object = layerCallObject(node)
    if (object === null || !isSameFileServiceClass(object, classes, context)) return
    for (const argument of node.arguments) places.add(argument)
  })
  if (places.size === 0) return places
  const references = referencesByVariable(context)
  const exported = exportedVariablesIn(context, references, parents)
  const owned = new Set<Variable>()
  let grew = true
  while (grew) {
    grew = false
    for (const [variable, referencedAt] of references) {
      if (owned.has(variable) || exported.has(variable) || referencedAt.length === 0) continue
      if (!referencedAt.every((reference) => isInsideAllowedPlace(reference, places, parents))) continue
      owned.add(variable)
      for (const root of helperRootsOf(variable)) {
        if (places.has(root)) continue
        places.add(root)
        grew = true
      }
    }
  }
  return places
}

const GLOBAL_OBJECTS = Config.GLOBAL_OBJECTS

/** The global object a value denotes: `globalThis`, `global`, `window`, `self`, or a local alias of one. */
const globalObjectOf = (
  node: ESTree.Node,
  context: Context,
  seen: ReadonlySet<ESTree.Node>,
): string | null => {
  const current = unwrapExpression(node)
  if (seen.has(current)) return null
  if (current.type === 'Identifier') {
    if (GLOBAL_OBJECTS.has(current.name) && isGlobalUse(current, context.sourceCode.getScope)) return current.name
    const variable = variableOf(current, context.sourceCode.getScope)
    if (variable === null) return null
    const nextSeen = new Set(seen).add(current)
    for (const definition of variable.defs) {
      if (definition.type !== 'Variable') continue
      const declarator = definition.node
      if (declarator.type !== 'VariableDeclarator' || declarator.init === null) continue
      const found = globalObjectOf(declarator.init, context, nextSeen)
      if (found !== null) return found
    }
  }
  return null
}

/** A name that is read here, not one that is declared, imported or used as a property key. */
const isUseOfAName = (node: ESTree.Node, context: Context): boolean => {
  if (node.type !== 'Identifier') return false
  const definition = variableOf(node, context.sourceCode.getScope)?.defs[0]
  if (definition === undefined) return false
  // An alias of `Effect.x` was already reported where it was made.
  return !(definition.type === 'Variable' && definition.node.type === 'VariableDeclarator' &&
    definition.node.id.type === 'Identifier')
}

const importedFetchName = (node: ESTree.Node, context: Context): string | null => {
  if (node.type !== 'Identifier') return null
  const variable = variableOf(node, context.sourceCode.getScope)
  if (variable === null) return null
  for (const definition of variable.defs) {
    if (definition.type !== 'ImportBinding') continue
    const specifier = definition.node
    if (specifier.type === 'ImportSpecifier') {
      const imported = specifier.imported
      const importedName = imported.type === 'Identifier'
        ? imported.name
        : imported.type === 'Literal' && typeof imported.value === 'string'
        ? imported.value
        : null
      if (importedName === 'fetch' || specifier.local.name === 'fetch') return 'fetch'
    } else if (
      (specifier.type === 'ImportDefaultSpecifier' || specifier.type === 'ImportNamespaceSpecifier') &&
      specifier.local.name === 'fetch'
    ) {
      return 'fetch'
    }
  }
  return null
}

const isNamespaceImportObject = (node: ESTree.Node, context: Context): boolean => {
  const current = unwrapExpression(node)
  if (current.type !== 'Identifier') return false
  const variable = variableOf(current, context.sourceCode.getScope)
  if (variable === null) return false
  return variable.defs.some((definition) =>
    definition.type === 'ImportBinding' && definition.node.type === 'ImportNamespaceSpecifier'
  )
}

type PropertyNode = ESTree.Node & PropertyLike

const destructuredPropertiesOf = (pattern: ESTree.Node): ReadonlyArray<PropertyNode> => {
  if (!isWalkable(pattern) || typeof pattern['type'] !== 'string') return []
  const properties = pattern['properties']
  if (!Array.isArray(properties)) return []
  return properties.filter((property): property is PropertyNode =>
    isWalkable(property) && property['type'] === 'Property' && isNodeLike(property['key'])
  )
}

export const workBelongsToPorts = defineRule({
  meta: Config.meta,
  create(context: Context) {
    if (isTestFile(context.filename)) return {}
    return {
      Program() {
        const parents = parentNodesIn(context)
        const classes = serviceClassNodesIn(context)
        const places = allowedPlacesIn(context, classes, parents)
        const runPlaces = runPlacesIn(context)
        const reported = new Set<string>()

        const isNewlyReported = (node: ESTree.Node): boolean => {
          const key = `${node.type}:${node.start}:${node.end}`
          if (reported.has(key)) return false
          reported.add(key)
          return true
        }

        const reportWork = (node: ESTree.Node, name: string): void => {
          if (isInsideAllowedPlace(node, places, parents) || !isNewlyReported(node)) return
          context.report({
            node,
            messageId: 'workOutsideAService',
            data: { name, expected: Config.WORK_EXPECTED, actual: Config.WORK_ACTUAL, fix: Config.WORK_FIX },
          })
        }

        const reportStartedByHand = (node: ESTree.Node, name: string): void => {
          if (!isNewlyReported(node)) return
          context.report({
            node,
            messageId: 'startedByHand',
            data: { name, expected: Config.RUN_EXPECTED, actual: Config.RUN_ACTUAL, fix: Config.RUN_FIX },
          })
        }

        const reportContext = (node: ESTree.Node, name: string): void => {
          if (!isNewlyReported(node)) return
          context.report({
            node,
            messageId: 'contextEscapesRun',
            data: { name, expected: Config.CONTEXT_EXPECTED, actual: Config.CONTEXT_ACTUAL, fix: Config.CONTEXT_FIX },
          })
        }

        const reportFork = (node: ESTree.Node, name: string): void => {
          if (!isNewlyReported(node)) return
          context.report({
            node,
            messageId: 'detachedFork',
            data: { name, expected: Config.FORK_EXPECTED, actual: Config.FORK_ACTUAL, fix: Config.FORK_FIX },
          })
        }

        const checkEffectMember = (node: ESTree.Node): void => {
          const found = effectMemberOf(node, context)
          if (found === null) return
          const { member, module } = found
          const name = `${module}.${member}`
          if (module === 'Effect' && isInsideAllowedPlace(node, runPlaces, parents)) {
            if (Config.CONTEXT_MEMBERS.has(member)) reportContext(node, name)
            if (Config.DETACHED_FORK_MEMBERS.has(member)) reportFork(node, name)
          }
          if (Config.WORK_MEMBERS[module]?.has(member) === true) reportWork(node, name)
          if (module === 'Effect' && Config.RUNNER.test(member)) reportStartedByHand(node, name)
        }

        const reportDestructuredGlobals = (pattern: ESTree.Node, source: ESTree.Node): void => {
          if (globalObjectOf(source, context, new Set()) === null) return
          for (const property of destructuredPropertiesOf(pattern)) {
            const name = propertyKeyName(property)
            if (name !== null && Config.WORK_GLOBALS.has(name)) reportWork(property, name)
          }
        }

        walkNodes(context.sourceCode.ast, context.sourceCode.visitorKeys, (node) => {
          if (node.type === 'VariableDeclarator' && node.id.type === 'ObjectPattern' && node.init !== null) {
            reportDestructuredGlobals(node.id, node.init)
            return
          }
          if (node.type === 'AssignmentExpression' && node.left.type === 'ObjectPattern') {
            reportDestructuredGlobals(node.left, node.right)
            return
          }
          if (node.type === 'AssignmentPattern' && node.left.type === 'ObjectPattern') {
            reportDestructuredGlobals(node.left, node.right)
            return
          }
          if (node.type === 'MemberExpression') {
            const name = staticMemberName(node)
            if (name !== null && Config.WORK_GLOBALS.has(name)) {
              const isGlobal = globalObjectOf(node.object, context, new Set()) !== null
              const isImportedNamespace = name === 'fetch' && isNamespaceImportObject(node.object, context)
              if (isGlobal || isImportedNamespace) reportWork(node, name)
            }
            checkEffectMember(node)
            return
          }
          if (node.type === 'Identifier') {
            if (Config.WORK_GLOBALS.has(node.name) && isGlobalUse(node, context.sourceCode.getScope)) {
              reportWork(node, node.name)
              return
            }
            const importedFetch = importedFetchName(node, context)
            if (importedFetch !== null) {
              reportWork(node, importedFetch)
              return
            }
            if (isUseOfAName(node, context)) checkEffectMember(node)
          }
        })
      },
    }
  },
})

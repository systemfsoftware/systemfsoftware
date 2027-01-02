import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { originFinalMember, originFirstMember, resolveImportOrigin } from '@systemfsoftware/oxlint-import-origin'
import { MACHINE_IMPORT_NAME, walkNodes, WORKFLOW_SOURCE } from '@systemfsoftware/oxlint-make-boundary'
import { DISCARDED_ACTUAL, EXPECTED, FIX, meta, UNRUN_ACTUAL } from './machine-built-is-run.config.js'
import { variableOf } from './ReferenceClassification.js'
import { isTestFile } from './workflow-match-exhaustive.config.js'

export type MessageIds = 'unrunMachine' | 'discardedMachine'

interface ExpressionWrapper {
  readonly expression: ESTree.Node
}

type MachineMember = 'make' | 'run'

interface MachineInvocation {
  readonly member: MachineMember
  readonly args: ReadonlyArray<ESTree.Node>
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

const machineMemberOf = (node: ESTree.Node, context: Context): string | null => {
  const origin = resolveImportOrigin(node, context.sourceCode.getScope)
  if (origin === null || origin.source !== WORKFLOW_SOURCE) return null
  const namespace = originFirstMember(origin)
  const member = originFinalMember(origin)
  // Program.run takes a machine too, and its host runs it.
  return namespace === MACHINE_IMPORT_NAME || (namespace === 'Program' && member === 'run') ? member : null
}

const isFunctionNode = (node: ESTree.Node): boolean =>
  node.type === 'ArrowFunctionExpression' || node.type === 'FunctionDeclaration' ||
  node.type === 'FunctionExpression'

// Machine.run takes the machine itself, Program.run takes { machine, input }.
const machineIn = (argument: ESTree.Node): ESTree.Node => {
  if (argument.type !== 'ObjectExpression') return argument
  for (const property of argument.properties) {
    if (property.type !== 'Property' || property.computed || property.key.type !== 'Identifier') continue
    if (property.key.name === 'machine') return property.value
  }
  return argument
}

const invocationOf = (call: ESTree.CallExpression, context: Context): MachineInvocation | null => {
  const callee = unwrapExpression(call.callee)
  let args: ReadonlyArray<ESTree.Node> = call.arguments
  if (callee.type === 'MemberExpression') {
    const wrapper = staticMemberName(callee)
    if (wrapper === 'bind') return null
    if (wrapper === 'call') args = call.arguments.slice(1)
    if (wrapper === 'apply') {
      const list = call.arguments[1]
      const collected: ESTree.Node[] = []
      if (list !== undefined && list.type === 'ArrayExpression') {
        for (const element of list.elements) {
          if (element !== null && isNodeLike(element)) collected.push(element)
        }
      }
      args = collected
    }
  }
  const member = machineMemberOf(callee, context)
  if (member !== 'make' && member !== 'run') return null
  return { member, args: member === 'run' ? args.map(machineIn) : args }
}

const addCalls = (
  into: Set<ESTree.CallExpression>,
  from: ReadonlySet<ESTree.CallExpression>,
): void => {
  for (const call of from) into.add(call)
}

const machineCallsReturnedBy = (
  fn: ESTree.Node,
  context: Context,
  seen: Set<unknown>,
): Set<ESTree.CallExpression> => {
  const found = new Set<ESTree.CallExpression>()
  if (seen.has(fn)) return found
  seen.add(fn)
  if (fn.type === 'ArrowFunctionExpression') {
    const body = fn.body
    if (body.type !== 'BlockStatement') {
      addCalls(found, machineCallsIn(body, context, seen))
      return found
    }
    collectReturnCalls(body, context, seen, found)
    return found
  }
  if ((fn.type === 'FunctionDeclaration' || fn.type === 'FunctionExpression') && fn.body !== null) {
    collectReturnCalls(fn.body, context, seen, found)
  }
  return found
}

const collectReturnCalls = (
  root: ESTree.Node,
  context: Context,
  seen: Set<unknown>,
  found: Set<ESTree.CallExpression>,
): void => {
  const step = (value: unknown): void => {
    if (!isNodeLike(value)) return
    if (isFunctionNode(value)) return
    if (value.type === 'ReturnStatement') {
      if (value.argument !== null) addCalls(found, machineCallsIn(value.argument, context, seen))
      return
    }
    for (const key of context.sourceCode.visitorKeys[value.type] ?? []) {
      const child = isWalkable(value) ? value[key] : undefined
      if (Array.isArray(child)) {
        for (const entry of child) step(entry)
      } else {
        step(child)
      }
    }
  }
  step(root)
}

const machineCallsFromFunctionBinding = (
  identifier: ESTree.Node,
  context: Context,
  seen: Set<unknown>,
): Set<ESTree.CallExpression> => {
  const found = new Set<ESTree.CallExpression>()
  if (identifier.type !== 'Identifier') return found
  const variable = variableOf(identifier, context.sourceCode.getScope)
  if (variable === null || seen.has(variable)) return found
  seen.add(variable)
  for (const definition of variable.defs) {
    if (definition.type === 'FunctionName' && isFunctionNode(definition.node)) {
      addCalls(found, machineCallsReturnedBy(definition.node, context, seen))
      continue
    }
    if (definition.type !== 'Variable') continue
    const declaration = definition.parent
    if (declaration === null || declaration.type !== 'VariableDeclaration' || declaration.kind !== 'const') continue
    const declarator = definition.node
    if (declarator.type !== 'VariableDeclarator' || declarator.init === null) continue
    const init = unwrapExpression(declarator.init)
    if (isFunctionNode(init)) {
      addCalls(found, machineCallsReturnedBy(init, context, seen))
    } else if (init.type === 'Identifier') {
      addCalls(found, machineCallsFromFunctionBinding(init, context, seen))
    }
  }
  return found
}

const machineCallsFromConst = (
  identifier: ESTree.Node,
  context: Context,
  seen: Set<unknown>,
): Set<ESTree.CallExpression> => {
  const found = new Set<ESTree.CallExpression>()
  if (identifier.type !== 'Identifier') return found
  const variable = variableOf(identifier, context.sourceCode.getScope)
  if (variable === null || seen.has(variable)) return found
  seen.add(variable)
  for (const definition of variable.defs) {
    if (definition.type !== 'Variable') continue
    const declaration = definition.parent
    if (declaration === null || declaration.type !== 'VariableDeclaration' || declaration.kind !== 'const') continue
    const declarator = definition.node
    if (declarator.type !== 'VariableDeclarator' || declarator.init === null) continue
    addCalls(found, machineCallsIn(declarator.init, context, seen))
  }
  return found
}

const machineCallsIn = (
  node: ESTree.Node,
  context: Context,
  seen: Set<unknown>,
): Set<ESTree.CallExpression> => {
  const current = unwrapExpression(node)
  if (current.type === 'CallExpression') {
    const invocation = invocationOf(current, context)
    if (invocation !== null) {
      return invocation.member === 'make' ? new Set([current]) : new Set()
    }
    const callee = unwrapExpression(current.callee)
    return callee.type === 'Identifier'
      ? machineCallsFromFunctionBinding(callee, context, seen)
      : new Set()
  }
  if (current.type === 'Identifier') return machineCallsFromConst(current, context, seen)
  if (current.type === 'ConditionalExpression') {
    const found = new Set(machineCallsIn(current.consequent, context, seen))
    addCalls(found, machineCallsIn(current.alternate, context, seen))
    return found
  }
  if (current.type === 'LogicalExpression') {
    const found = new Set(machineCallsIn(current.left, context, seen))
    addCalls(found, machineCallsIn(current.right, context, seen))
    return found
  }
  return new Set()
}

export const machineBuiltIsRun = defineRule({
  meta,
  create(context: Context) {
    if (isTestFile(context.filename)) return {}
    return {
      Program() {
        const makeCalls: ESTree.CallExpression[] = []
        const reached = new Set<ESTree.CallExpression>()
        const discarded: Array<{ readonly node: ESTree.UnaryExpression; readonly makes: Set<ESTree.CallExpression> }> =
          []

        walkNodes(context.sourceCode.ast, context.sourceCode.visitorKeys, (node) => {
          if (node.type === 'CallExpression') {
            const invocation = invocationOf(node, context)
            if (invocation === null) return
            if (invocation.member === 'make') {
              makeCalls.push(node)
              return
            }
            const machine = invocation.args[0]
            if (machine === undefined || machine.type === 'SpreadElement') return
            addCalls(reached, machineCallsIn(machine, context, new Set()))
            return
          }
          if (node.type === 'UnaryExpression' && node.operator === 'void') {
            const makes = machineCallsIn(node.argument, context, new Set())
            if (makes.size > 0) discarded.push({ node, makes })
          }
        })

        const handledMakes = new Set<ESTree.CallExpression>()
        for (const { node, makes } of discarded) {
          for (const make of makes) handledMakes.add(make)
          context.report({
            node,
            messageId: 'discardedMachine',
            data: {
              name: 'void machine',
              expected: EXPECTED,
              actual: DISCARDED_ACTUAL,
              fix: FIX,
            },
          })
        }
        for (const make of makeCalls) {
          if (reached.has(make) || handledMakes.has(make)) continue
          context.report({
            node: make,
            messageId: 'unrunMachine',
            data: {
              name: 'a machine built by Machine.make',
              expected: EXPECTED,
              actual: UNRUN_ACTUAL,
              fix: FIX,
            },
          })
        }
      },
    }
  },
})

import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { effectModulePath, isEffectBarrel, resolveImportOrigin } from '@systemfsoftware/oxlint-import-origin'

import {
  CAUSE_DIE_MODULE,
  DIE_MODULE,
  FAIL_CAUSE_MODULE,
  FN_MODULE,
  FROM_OPTION_MODULE,
  GEN_MODULE,
  GET_OR_ELSE_MODULE,
  MAPPER_MODULES,
  MATCH_MODULE,
  meta,
  NARROWER_MODULES,
  OPTION_MAP_MODULE,
  OR_DIE_MODULE,
  PIPE_MEMBER,
  PIPE_MODULES,
  SERVICE_OPTION_MODULE,
  THROWING_CONSUMER_MODULES,
} from './no-die-on-service-option.config.js'

export type MessageIds = 'defectOnNone'

type FunctionNode = ESTree.Function | ESTree.ArrowFunctionExpression

/** The scope-lookup closure (`context.sourceCode.getScope`). */
type GetScope = (node: ESTree.Node) => unknown

interface ReferenceLike {
  readonly identifier: ESTree.Node
  readonly resolved: VariableLike | null
}

interface DefinitionLike {
  readonly type: string
  readonly node: ESTree.Node
  readonly parent: ESTree.Node | null
}

interface VariableLike {
  readonly references: readonly ReferenceLike[]
  readonly defs: readonly DefinitionLike[]
}

interface ScopeLike {
  readonly upper: ScopeLike | null
  readonly references: readonly ReferenceLike[]
  readonly set: ReadonlyMap<string, VariableLike>
}

interface SinkSite {
  readonly node: ESTree.Node
  readonly label: string
}

interface Search {
  finding: SinkSite | null
  readonly visited: Set<ESTree.Node>
}

/** The binding whose Option a read reaches, so a later `if` can be tied back to the same read. */
type OptionKey =
  | { readonly kind: 'node'; readonly node: ESTree.Node }
  | { readonly kind: 'binding'; readonly variable: VariableLike }

const isScopeLike = (value: unknown): value is ScopeLike =>
  typeof value === 'object' &&
  value !== null &&
  'references' in value &&
  'upper' in value &&
  'set' in value

const isFunctionNode = (node: ESTree.Node): node is FunctionNode =>
  node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression'

const isGeneratorFunction = (node: FunctionNode): boolean =>
  node.type !== 'ArrowFunctionExpression' && node.generator === true

const staticMemberNameOf = (member: ESTree.MemberExpression): string | null => {
  if (member.computed === true) {
    const property = member.property
    return property.type === 'Literal' && typeof property.value === 'string' ? property.value : null
  }
  return member.property.type === 'Identifier' ? member.property.name : null
}

/** The outermost TypeScript wrapper or parentheses around `node`, which is what its consumer sees. */
const wrapperOf = (node: ESTree.Node): ESTree.Node => {
  let current = node
  for (;;) {
    const parent: ESTree.Node | null = current.parent ?? null
    if (
      parent !== null &&
      (parent.type === 'TSAsExpression' ||
        parent.type === 'TSSatisfiesExpression' ||
        parent.type === 'TSNonNullExpression' ||
        parent.type === 'TSTypeAssertion' ||
        parent.type === 'ParenthesizedExpression') &&
      parent.expression === current
    ) {
      current = parent
      continue
    }
    return current
  }
}

const unwrapExpression = (node: ESTree.Node): ESTree.Node => {
  let current = node
  for (;;) {
    if (
      current.type === 'TSAsExpression' ||
      current.type === 'TSSatisfiesExpression' ||
      current.type === 'TSNonNullExpression' ||
      current.type === 'TSTypeAssertion' ||
      current.type === 'TSInstantiationExpression'
    ) {
      current = current.expression
      continue
    }
    return current
  }
}

/**
 * The module path an origin denotes, keyed the way the vendored Effect names its exports:
 * `Effect/die`, `Option/match`, `Cause/die`. A root-barrel or `effect/<area>` import folds the
 * imported name into the module (`effect` + `Effect` is `Effect`); a deeper subpath is the module
 * itself and its imported name is a member (`effect/Effect` + `serviceOption` is `Effect/serviceOption`).
 */
const originModulePath = (source: string, importedName: string | null, path: readonly string[]): string | null => {
  const barrel = isEffectBarrel(source)
  if (importedName !== null) {
    const module = effectModulePath(source, importedName)
    if (module === null) return null
    return [module, ...(barrel ? path : [importedName, ...path])].join('/')
  }
  const module = effectModulePath(source, null)
  return module === null ? null : [module, ...path].join('/')
}

const enclosingFunctionOf = (node: ESTree.Node): FunctionNode | null => {
  let current: ESTree.Node | null = node.parent ?? null
  while (current !== null) {
    if (isFunctionNode(current)) return current
    current = current.parent ?? null
  }
  return null
}

const scopeAt = (node: ESTree.Node, getScope: GetScope): ScopeLike | null => {
  const value: unknown = getScope(node)
  return isScopeLike(value) ? value : null
}

/** The variable a declared identifier binds, searched up the scope chain like the resolver does. */
const variableOfBinding = (identifier: ESTree.Node, getScope: GetScope): VariableLike | null => {
  if (identifier.type !== 'Identifier') return null
  let scope = scopeAt(identifier, getScope)
  while (scope !== null) {
    const variable = scope.set.get(identifier.name)
    if (variable !== undefined) return variable
    scope = scope.upper
  }
  return null
}

/** The variable a reference identifier resolves to, or `null` for an unresolved or shadowed name. */
const variableOfReference = (identifier: ESTree.Node, getScope: GetScope): VariableLike | null => {
  let scope = scopeAt(identifier, getScope)
  while (scope !== null) {
    const reference = scope.references.find((candidate) => candidate.identifier === identifier)
    if (reference !== undefined) return reference.resolved
    scope = scope.upper
  }
  return null
}

const referencesOfBinding = (variable: VariableLike, excluded: ESTree.Node): readonly ESTree.Node[] =>
  variable.references.flatMap((reference) => (reference.identifier === excluded ? [] : [reference.identifier]))

/** The callee to resolve, seeing through the traced form `Effect.fn('name')(generator)`. */
const fnCalleeOf = (call: ESTree.CallExpression): ESTree.Node =>
  call.callee.type === 'CallExpression' ? call.callee.callee : call.callee

/** The `Effect.gen`/`Effect.fn` generator runs as part of the branch that contains it, not behind a boundary. */
const isTransparentGenerator = (
  node: FunctionNode,
  root: ESTree.Node,
  moduleOfCallee: (node: ESTree.Node) => string | null,
): boolean => {
  if (!isGeneratorFunction(node)) return false
  const call = node.parent ?? null
  if (call === null || call.type !== 'CallExpression') return false
  if (!call.arguments.some((argument) => argument === node)) return false
  const origin = moduleOfCallee(fnCalleeOf(call))
  if (origin === GEN_MODULE) return true
  if (origin !== FN_MODULE) return false
  if (call === root) return true
  const outer = call.parent ?? null
  return outer !== null && outer.type === 'CallExpression' && outer.callee === call
}

const isWithin = (
  node: ESTree.Node,
  root: ESTree.Node,
  moduleOfCallee: (node: ESTree.Node) => string | null,
): boolean => {
  let current: ESTree.Node = node
  for (;;) {
    if (current === root) return true
    if (isFunctionNode(current) && current !== root && !isTransparentGenerator(current, root, moduleOfCallee)) {
      return false
    }
    const parent: ESTree.Node | null = current.parent ?? null
    if (parent === null) return false
    current = parent
  }
}

/** Every path through the statement ends in `return` or `throw`. */
const definitelyExits = (node: ESTree.Node | null): boolean => {
  if (node === null) return false
  if (node.type === 'ReturnStatement' || node.type === 'ThrowStatement') return true
  if (node.type === 'BlockStatement') {
    const last = node.body[node.body.length - 1]
    return last !== undefined && definitelyExits(last)
  }
  if (node.type === 'IfStatement') {
    return node.alternate !== null && definitelyExits(node.consequent) && definitelyExits(node.alternate)
  }
  return false
}

const noneHandlerOf = (config: ESTree.Node | null): ESTree.Node | null => {
  if (config === null) return null
  const node = unwrapExpression(config)
  if (node.type !== 'ObjectExpression') return null
  for (const property of node.properties) {
    if (property.type !== 'Property' || property.computed) continue
    const key = property.key
    const name = key.type === 'Identifier'
      ? key.name
      : key.type === 'Literal' && typeof key.value === 'string'
      ? key.value
      : null
    if (name === 'onNone') return property.value
  }
  return null
}

const causeDieArgument = (
  call: ESTree.CallExpression,
  moduleOfCallee: (node: ESTree.Node) => string | null,
): boolean => {
  const argument = call.arguments[0]
  if (argument === undefined) return false
  const value = unwrapExpression(argument)
  return value.type === 'CallExpression' && moduleOfCallee(value.callee) === CAUSE_DIE_MODULE
}

interface NarrowingContext {
  readonly test: ESTree.Node
  readonly noneOnTrue: boolean
  readonly bothSidesNone: boolean
}

export const noDieOnServiceOption = defineRule({
  meta,
  create(context: Context) {
    const getScope: GetScope = (node) => context.sourceCode.getScope(node)
    const sourceCode = context.sourceCode

    const reads: ESTree.CallExpression[] = []
    const sinks: SinkSite[] = []
    const narrowers: ESTree.CallExpression[] = []

    const collapse = (text: string): string => text.replace(/\s+/gu, ' ').trim()

    const textOf = (node: ESTree.Node): string => collapse(sourceCode.getText(node))

    function moduleOf(node: ESTree.Node): string | null {
      const origin = resolveImportOrigin(node, getScope)
      return origin === null ? null : originModulePath(origin.source, origin.importedName, origin.path)
    }

    function moduleOfCallee(node: ESTree.Node): string | null {
      return moduleOf(node)
    }

    const record = (node: ESTree.Node, search: Search): void => {
      if (search.finding !== null) return
      search.finding = { node, label: textOf(node) }
    }

    function firstSinkWithin(root: ESTree.Node | null): SinkSite | null {
      if (root === null) return null
      for (const site of sinks) {
        if (isWithin(site.node, root, moduleOfCallee)) return site
      }
      return null
    }

    function recordWithin(root: ESTree.Node | null, search: Search): boolean {
      if (root === null) return search.finding !== null
      if (search.finding !== null) return true
      const site = firstSinkWithin(root)
      if (site === null) return false
      search.finding = site
      return true
    }

    const isOrDie = (node: ESTree.Node): boolean => {
      const value = unwrapExpression(node)
      return moduleOf(value.type === 'CallExpression' ? value.callee : value) === OR_DIE_MODULE
    }

    const orDieCalleeOf = (node: ESTree.Node): ESTree.Node => {
      const value = unwrapExpression(node)
      return value.type === 'CallExpression' ? value.callee : value
    }

    /** An `Effect.orDie` step that runs after `current` in a pipeline; one before it sees no typed failure yet. */
    const orDieAfter = (steps: readonly ESTree.Node[], current: ESTree.Node): ESTree.Node | null => {
      const index = steps.findIndex((step) => step === current)
      const step = steps.slice(index + 1).find((argument) => isOrDie(argument))
      return step === undefined ? null : orDieCalleeOf(step)
    }

    /** `Effect.orDie` above any `Effect.fromOption` of the read turns its typed failure into a defect. */
    function orDieAbove(start: ESTree.Node): ESTree.Node | null {
      let current: ESTree.Node = start
      for (let hop = 0; hop < 64; hop += 1) {
        const parent: ESTree.Node | null = current.parent ?? null
        if (parent === null) return null
        if (isFunctionNode(parent)) {
          if (parent.type === 'ArrowFunctionExpression' && parent.body === current) {
            current = parent
            continue
          }
          return null
        }
        if (parent.type === 'ReturnStatement' && parent.argument === current) {
          const enclosing = enclosingFunctionOf(parent)
          if (enclosing === null) return null
          current = enclosing
          continue
        }
        if (
          parent.type === 'MemberExpression' && parent.object === current && staticMemberNameOf(parent) === PIPE_MEMBER
        ) {
          const call = parent.parent ?? null
          if (call === null || call.type !== 'CallExpression' || call.callee !== parent) return null
          const step = call.arguments.find((argument) => isOrDie(argument))
          if (step !== undefined) return orDieCalleeOf(step)
          current = call
          continue
        }
        if (parent.type === 'CallExpression') {
          if (!parent.arguments.some((argument) => argument === current)) return null
          const origin = moduleOf(parent.callee)
          if (origin === OR_DIE_MODULE) return parent.callee
          if (
            (parent.callee.type === 'MemberExpression' && staticMemberNameOf(parent.callee) === PIPE_MEMBER) ||
            (origin !== null && PIPE_MODULES.has(origin))
          ) {
            const orDie = orDieAfter(parent.arguments, current)
            if (orDie !== null) return orDie
            current = parent
            continue
          }
          if (origin !== null && MAPPER_MODULES.has(origin)) {
            current = parent
            continue
          }
          return null
        }
        return null
      }
      return null
    }

    function checkOrDie(fromOption: ESTree.Node, search: Search): void {
      const orDie = orDieAbove(fromOption)
      if (orDie !== null) record(orDie, search)
    }

    const denotes = (argument: ESTree.Node, key: OptionKey): boolean => {
      const value = unwrapExpression(argument)
      if (key.kind === 'node') return value === key.node
      return value.type === 'Identifier' && variableOfReference(value, getScope) === key.variable
    }

    /** The enclosing `if`/conditional test a narrower call sits in, with `!` and left-most `&&` chains climbed. */
    const narrowingContext = (
      call: ESTree.CallExpression,
    ): NarrowingContext | null => {
      const origin = moduleOf(call.callee)
      if (origin === null || !NARROWER_MODULES.has(origin)) return null
      let test: ESTree.Node = call
      let inverted = false
      for (;;) {
        const parent: ESTree.Node | null = test.parent ?? null
        if (parent === null) break
        if (parent.type === 'UnaryExpression' && parent.operator === '!' && parent.argument === test) {
          inverted = !inverted
          test = parent
          continue
        }
        if (parent.type === 'LogicalExpression' && parent.operator === '&&' && parent.left === test) {
          test = parent
          continue
        }
        break
      }
      const noneOnTrue = (origin === 'Option/isNone') !== inverted
      // `isNone(v) && c` is false on None whenever `c` is, so neither side of it is None-free.
      return { test, noneOnTrue, bothSidesNone: noneOnTrue && test !== call && !inverted }
    }

    const noneSideOf = (contextResult: NarrowingContext): ESTree.Node | null => {
      const parent = contextResult.test.parent ?? null
      if (parent === null) return null
      if (contextResult.bothSidesNone) return parent
      const noneOnTrue = contextResult.noneOnTrue
      if (parent.type === 'IfStatement' && parent.test === contextResult.test) {
        return noneOnTrue ? parent.consequent : parent.alternate
      }
      if (parent.type === 'ConditionalExpression' && parent.test === contextResult.test) {
        return noneOnTrue ? parent.consequent : parent.alternate
      }
      return null
    }

    /** A later `if` on the same Option whose None side exits ends reachability on None. */
    function subsequentNoneSideExits(statement: ESTree.Node, key: OptionKey): boolean {
      for (const narrower of narrowers) {
        if (!isWithin(narrower, statement, moduleOfCallee)) continue
        const argument = narrower.arguments[0]
        if (argument === undefined || !denotes(argument, key)) continue
        const narrowing = narrowingContext(narrower)
        if (narrowing === null) continue
        const noneSide = noneSideOf(narrowing)
        if (noneSide !== null && definitelyExits(noneSide)) return true
      }
      return false
    }

    /** Statements after a narrowing `if` remain reachable on None while its None side can fall through. */
    function afterNarrowing(ifStatement: ESTree.IfStatement, key: OptionKey, search: Search): void {
      const at = narrowingOfIf(ifStatement, key)
      if (at === null) return
      const noneSide = at.noneOnTrue ? ifStatement.consequent : ifStatement.alternate
      if (noneSide !== null && definitelyExits(noneSide)) return
      const parent = ifStatement.parent ?? null
      let body: readonly ESTree.Statement[] | null = null
      if (parent !== null && parent.type === 'BlockStatement') body = parent.body
      else if (parent !== null && parent.type === 'Program') body = parent.body
      if (body === null) return
      const index = body.findIndex((statement) => statement === ifStatement)
      if (index < 0) return
      for (let position = index + 1; position < body.length; position += 1) {
        const statement = body[position]
        if (statement === undefined) return
        const later = statement.type === 'IfStatement' ? narrowingOfIf(statement, key) : null
        if (later !== null && statement.type === 'IfStatement') {
          const laterNone = later.noneOnTrue ? statement.consequent : statement.alternate
          if (recordWithin(laterNone, search)) return
          if (laterNone !== null && definitelyExits(laterNone)) return
          continue
        }
        if (recordWithin(statement, search)) return
        if (subsequentNoneSideExits(statement, key)) return
        if (definitelyExits(statement)) return
      }
    }

    const narrowingOfIf = (
      ifStatement: ESTree.IfStatement,
      key: OptionKey,
    ): { readonly noneOnTrue: boolean } | null => {
      for (const narrower of narrowers) {
        const argument = narrower.arguments[0]
        if (argument === undefined || !denotes(argument, key)) continue
        const narrowing = narrowingContext(narrower)
        if (narrowing === null) continue
        const parent = narrowing.test.parent ?? null
        if (parent === null || parent.type !== 'IfStatement' || parent !== ifStatement) continue
        if (narrowing.bothSidesNone) return null
        return { noneOnTrue: narrowing.noneOnTrue }
      }
      return null
    }

    function visitNarrower(call: ESTree.CallExpression, key: OptionKey, search: Search): void {
      const narrowing = narrowingContext(call)
      if (narrowing === null) return
      const parent = narrowing.test.parent ?? null
      if (parent === null) return
      if (narrowing.bothSidesNone) {
        recordWithin(parent, search)
        return
      }
      const noneOnTrue = narrowing.noneOnTrue
      if (parent.type === 'IfStatement' && parent.test === narrowing.test) {
        if (noneOnTrue) recordWithin(narrowing.test, search)
        const noneSide = noneOnTrue ? parent.consequent : parent.alternate
        if (recordWithin(noneSide, search)) return
        afterNarrowing(parent, key, search)
        return
      }
      if (parent.type === 'ConditionalExpression' && parent.test === narrowing.test) {
        recordWithin(noneOnTrue ? parent.consequent : parent.alternate, search)
      }
    }

    function visitOptionPipeSteps(steps: readonly ESTree.Node[], search: Search): void {
      for (const step of steps) {
        const value = unwrapExpression(step)
        if (value.type === 'CallExpression') {
          const origin = moduleOf(value.callee)
          if (origin === MATCH_MODULE) analyzeNoneHandler(noneHandlerOf(value.arguments[0] ?? null), search)
          else if (origin === GET_OR_ELSE_MODULE) analyzeNoneHandler(value.arguments[0] ?? null, search)
          else if (origin === FROM_OPTION_MODULE) checkOrDie(value, search)
          else if (origin !== null && THROWING_CONSUMER_MODULES.has(origin)) record(value.callee, search)
          continue
        }
        const origin = moduleOf(value)
        if (origin !== null && THROWING_CONSUMER_MODULES.has(origin)) record(value, search)
        else if (origin === FROM_OPTION_MODULE) checkOrDie(value, search)
      }
    }

    function analyzeNoneHandler(handler: ESTree.Node | null, search: Search): void {
      if (handler === null) return
      const value = unwrapExpression(handler)
      const origin = value.type === 'CallExpression' ? moduleOf(value.callee) : moduleOf(value)
      if (origin !== null && THROWING_CONSUMER_MODULES.has(origin)) {
        record(value.type === 'CallExpression' ? value.callee : value, search)
        return
      }
      recordWithin(value, search)
    }

    function analyzeFunctionParameter(fn: FunctionNode, search: Search): void {
      const parameter = fn.params[0]
      if (parameter === undefined) {
        recordWithin(fn.body, search)
        return
      }
      const identifier = parameter.type === 'AssignmentPattern' ? parameter.left : parameter
      const variable = identifier.type === 'Identifier' ? variableOfBinding(identifier, getScope) : null
      // A handler that never reads its Option as a whole runs the same on None as on Some.
      if (
        identifier.type !== 'Identifier' || variable === null || referencesOfBinding(variable, identifier).length === 0
      ) {
        recordWithin(fn.body, search)
        return
      }
      const key: OptionKey = { kind: 'binding', variable }
      for (const reference of referencesOfBinding(variable, identifier)) {
        if (search.visited.has(reference)) continue
        visitOptionValue(reference, key, search)
      }
    }

    function analyzeHandler(handler: ESTree.Node | null, search: Search): void {
      if (handler === null) return
      const value = unwrapExpression(handler)
      if (isFunctionNode(value)) {
        analyzeFunctionParameter(value, search)
        return
      }
      if (value.type === 'CallExpression') {
        const origin = moduleOf(value.callee)
        if (origin === MATCH_MODULE) {
          analyzeNoneHandler(noneHandlerOf(value.arguments[0] ?? null), search)
          return
        }
        if (origin === GET_OR_ELSE_MODULE) {
          analyzeNoneHandler(value.arguments[0] ?? null, search)
          return
        }
        if (origin !== null && THROWING_CONSUMER_MODULES.has(origin)) {
          record(value.callee, search)
          return
        }
        if (origin === FROM_OPTION_MODULE) {
          checkOrDie(value, search)
          return
        }
        if (origin === FN_MODULE || moduleOf(fnCalleeOf(value)) === FN_MODULE) {
          const generator = value.arguments[0]
          if (generator !== undefined && isFunctionNode(generator)) analyzeFunctionParameter(generator, search)
        }
        return
      }
      const origin = moduleOf(value)
      if (origin !== null && THROWING_CONSUMER_MODULES.has(origin)) {
        record(value, search)
        return
      }
      if (origin === FROM_OPTION_MODULE) checkOrDie(value, search)
    }

    function visitOptionValue(start: ESTree.Node, key: OptionKey, search: Search): void {
      if (search.visited.has(start)) return
      search.visited.add(start)
      const node = wrapperOf(start)
      const parent = node.parent ?? null
      if (parent === null) return
      if (parent.type === 'VariableDeclarator' && parent.init === node && parent.id.type === 'Identifier') {
        const variable = variableOfBinding(parent.id, getScope)
        if (variable === null) return
        const bound: OptionKey = { kind: 'binding', variable }
        for (const reference of referencesOfBinding(variable, parent.id)) {
          if (search.visited.has(reference)) continue
          visitOptionValue(reference, bound, search)
        }
        return
      }
      if (parent.type === 'MemberExpression' && parent.object === node && staticMemberNameOf(parent) === PIPE_MEMBER) {
        const call = parent.parent ?? null
        if (call !== null && call.type === 'CallExpression' && call.callee === parent) {
          visitOptionPipeSteps(call.arguments, search)
        }
        return
      }
      if (parent.type !== 'CallExpression') return
      if (!parent.arguments.some((argument) => argument === node)) return
      if (parent.callee.type === 'CallExpression') {
        const origin = moduleOf(parent.callee.callee)
        if (origin === MATCH_MODULE) analyzeNoneHandler(noneHandlerOf(parent.callee.arguments[0] ?? null), search)
        else if (origin === GET_OR_ELSE_MODULE) analyzeNoneHandler(parent.callee.arguments[0] ?? null, search)
        else if (origin === FROM_OPTION_MODULE) checkOrDie(parent, search)
        else if (origin !== null && THROWING_CONSUMER_MODULES.has(origin)) record(parent.callee.callee, search)
        return
      }
      const origin = moduleOf(parent.callee)
      if (origin === MATCH_MODULE) analyzeNoneHandler(noneHandlerOf(parent.arguments[1] ?? null), search)
      else if (origin === GET_OR_ELSE_MODULE) analyzeNoneHandler(parent.arguments[1] ?? null, search)
      else if (origin === FROM_OPTION_MODULE) checkOrDie(parent, search)
      else if (origin !== null && THROWING_CONSUMER_MODULES.has(origin)) record(parent.callee, search)
      else if (origin !== null && NARROWER_MODULES.has(origin)) visitNarrower(parent, key, search)
      else if (origin !== null && PIPE_MODULES.has(origin) && parent.arguments[0] === node) {
        visitOptionPipeSteps(parent.arguments.slice(1), search)
      }
    }

    function visitEffectPipeSteps(steps: readonly ESTree.Node[], search: Search): void {
      for (const step of steps) {
        const value = unwrapExpression(step)
        if (value.type !== 'CallExpression') continue
        const origin = moduleOf(value.callee)
        if (origin === null || !MAPPER_MODULES.has(origin)) continue
        const handler = value.arguments[0] ?? null
        analyzeHandler(handler, search)
        // Only the first mapper sees the read's Option; a later one sees what that mapper made of it,
        // which stays the same Option only through `Option.map`.
        const made = handler === null ? null : unwrapExpression(handler)
        if (made === null || made.type !== 'CallExpression' || moduleOf(made.callee) !== OPTION_MAP_MODULE) return
      }
    }

    function visitEffectValue(start: ESTree.Node, search: Search): void {
      if (search.visited.has(start)) return
      search.visited.add(start)
      const node = wrapperOf(start)
      const parent = node.parent ?? null
      if (parent === null) return
      if (parent.type === 'YieldExpression' && parent.argument === node) {
        visitOptionValue(parent, { kind: 'node', node: parent }, search)
        return
      }
      if (parent.type === 'VariableDeclarator' && parent.init === node && parent.id.type === 'Identifier') {
        const variable = variableOfBinding(parent.id, getScope)
        if (variable === null) return
        for (const reference of referencesOfBinding(variable, parent.id)) {
          if (search.visited.has(reference)) continue
          visitEffectValue(reference, search)
        }
        return
      }
      if (parent.type === 'MemberExpression' && parent.object === node && staticMemberNameOf(parent) === PIPE_MEMBER) {
        const call = parent.parent ?? null
        if (call !== null && call.type === 'CallExpression' && call.callee === parent) {
          visitEffectPipeSteps(call.arguments, search)
        }
        return
      }
      if (parent.type !== 'CallExpression') return
      if (!parent.arguments.some((argument) => argument === node)) return
      if (parent.callee.type === 'CallExpression') {
        const origin = moduleOf(parent.callee.callee)
        if (origin !== null && MAPPER_MODULES.has(origin)) analyzeHandler(parent.callee.arguments[0] ?? null, search)
        return
      }
      const origin = moduleOf(parent.callee)
      if (origin !== null && MAPPER_MODULES.has(origin)) {
        analyzeHandler(parent.arguments[1] ?? null, search)
        return
      }
      if (origin !== null && PIPE_MODULES.has(origin)) {
        const position = parent.arguments.findIndex((argument) => argument === node)
        if (position === 0) visitEffectPipeSteps(parent.arguments.slice(1), search)
      }
    }

    function analyzeRead(read: ESTree.CallExpression): void {
      const search: Search = { finding: null, visited: new Set() }
      visitEffectValue(read, search)
      const finding = search.finding
      if (finding === null) return
      const tagNode = read.arguments[0]
      const tag = tagNode === undefined ? textOf(read) : textOf(tagNode)
      const readParent = read.parent ?? null
      const fix = readParent !== null && readParent.type === 'YieldExpression' ? `yield* ${tag}` : tag
      context.report({
        node: read,
        messageId: 'defectOnNone',
        data: { tag, read: textOf(read), sink: finding.label, fix },
      })
    }

    return {
      CallExpression(node: ESTree.CallExpression) {
        const origin = moduleOf(node.callee)
        if (origin === SERVICE_OPTION_MODULE) {
          reads.push(node)
          return
        }
        if (origin === null) return
        if (origin === DIE_MODULE || THROWING_CONSUMER_MODULES.has(origin)) {
          sinks.push({ node, label: textOf(node.callee) })
          return
        }
        if (origin === FAIL_CAUSE_MODULE) {
          if (causeDieArgument(node, moduleOfCallee)) sinks.push({ node, label: textOf(node.callee) })
          return
        }
        if (NARROWER_MODULES.has(origin)) narrowers.push(node)
      },

      ThrowStatement(node: ESTree.ThrowStatement) {
        sinks.push({ node, label: 'throw' })
      },

      'Program:exit'() {
        for (const read of reads) analyzeRead(read)
      },
    }
  },
})

import { basename } from 'node:path'
import type {
  ArrowFunctionExpression,
  CallExpression,
  Expression,
  Function as OxcFunction,
  MemberExpression,
  Node,
} from 'oxc-parser'
import { childNodesOf, memberNameOf, propertyKeyNameOf, staticStringValue, unwrapExpression } from '../ast.js'
import type { ModuleModel, Origin } from '../model.js'
import type { Project } from '../project.js'
import type { Rule } from '../rule.js'
import type { Finding, RuleId } from '../types.js'

const EFFECT_MACHINE = '@systemfsoftware/effect-machine'
const EFFECT = 'effect'
const TEST_FILE_PATTERN = /\.(?:test|spec)\.(?:ts|tsx|mts|cts)$/

const BOUNDARY_CONSTRUCTOR_MEMBERS: ReadonlySet<string> = new Set([
  'make',
  'layer',
  'pgTable',
  'pgTableCreator',
  'mysqlTable',
  'mysqlTableCreator',
  'sqliteTable',
  'sqliteTableCreator',
  'singlestoreTable',
  'singlestoreTableCreator',
  'gelTable',
  'gelTableCreator',
])

const DECISION_MAKE_PATHS: readonly (readonly string[])[] = [['Workflow', 'make'], ['make']]
const DECIDE_FN_PATHS: readonly (readonly string[])[] = [['Workflow', 'decide'], ['decide']]
const MACHINE_WORK_PATHS: readonly (readonly string[])[] = [['Machine', 'work']]
const EFFECT_FN_PATHS: readonly (readonly string[])[] = [['Effect', 'fn'], ['fn']]
const EFFECT_FROM_RESULT_PATHS: readonly (readonly string[])[] = [['Effect', 'fromResult'], ['fromResult']]

const EXPRESSION_TYPES: ReadonlySet<string> = new Set([
  'Literal',
  'TemplateLiteral',
  'Identifier',
  'Super',
  'ArrayExpression',
  'ArrowFunctionExpression',
  'AssignmentExpression',
  'AwaitExpression',
  'BinaryExpression',
  'CallExpression',
  'ChainExpression',
  'ClassExpression',
  'ConditionalExpression',
  'FunctionExpression',
  'ImportExpression',
  'LogicalExpression',
  'NewExpression',
  'ObjectExpression',
  'ParenthesizedExpression',
  'SequenceExpression',
  'TaggedTemplateExpression',
  'ThisExpression',
  'UnaryExpression',
  'UpdateExpression',
  'YieldExpression',
  'MetaProperty',
  'JSXElement',
  'JSXFragment',
  'TSAsExpression',
  'TSSatisfiesExpression',
  'TSTypeAssertion',
  'TSNonNullExpression',
  'TSInstantiationExpression',
  'V8IntrinsicExpression',
  'MemberExpression',
])

const isExpressionNode = (node: Node): node is Expression => EXPRESSION_TYPES.has(node.type)

const isFunctionNode = (node: Node): node is OxcFunction | ArrowFunctionExpression =>
  node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' ||
  node.type === 'ArrowFunctionExpression' || node.type === 'TSDeclareFunction' ||
  node.type === 'TSEmptyBodyFunctionExpression'

const originMatches = (
  origin: Origin,
  packageName: string,
  paths: readonly (readonly string[])[],
): boolean =>
  origin.kind === 'library' && origin.packageName === packageName &&
  paths.some((path) => path.length === origin.path.length && path.every((part, index) => part === origin.path[index]))

const isDecideFnOrigin = (origin: Origin): boolean => originMatches(origin, EFFECT_MACHINE, DECIDE_FN_PATHS)
const isMachineWorkOrigin = (origin: Origin): boolean => originMatches(origin, EFFECT_MACHINE, MACHINE_WORK_PATHS)
const isEffectFnOrigin = (origin: Origin): boolean => originMatches(origin, EFFECT, EFFECT_FN_PATHS)
const isEffectFromResultOrigin = (origin: Origin): boolean => originMatches(origin, EFFECT, EFFECT_FROM_RESULT_PATHS)
const isEffectMemberOrigin = (origin: Origin, name: string): boolean =>
  originMatches(origin, EFFECT, [[`Effect`, name], [name]])

const isDecisionConstructorCall = (model: ModuleModel, call: CallExpression): boolean =>
  originMatches(model.originOfExpression(call.callee), EFFECT_MACHINE, DECISION_MAKE_PATHS)

interface PatternEntry {
  readonly path: readonly string[]
  readonly node: Node
  readonly rest: boolean
}

const patternEntriesOf = (pattern: Node, path: readonly string[] = []): readonly PatternEntry[] => {
  if (pattern.type === 'Identifier') return [{ path, node: pattern, rest: false }]
  if (pattern.type === 'AssignmentPattern') return patternEntriesOf(pattern.left, path)
  if (pattern.type === 'TSParameterProperty') return patternEntriesOf(pattern.parameter, path)
  if (pattern.type === 'RestElement') return [{ path, node: pattern, rest: true }]
  if (pattern.type === 'ObjectPattern') {
    const entries: PatternEntry[] = []
    for (const property of pattern.properties) {
      if (property.type === 'Property') {
        const key = propertyKeyNameOf(property.key, property.computed)
        entries.push(...patternEntriesOf(property.value, key === null ? path : [...path, key]))
      } else {
        entries.push(...patternEntriesOf(property.argument, path))
      }
    }
    return entries
  }
  if (pattern.type === 'ArrayPattern') {
    const entries: PatternEntry[] = []
    for (const element of pattern.elements) {
      if (element !== null) entries.push(...patternEntriesOf(element, path))
    }
    return entries
  }
  return []
}

const samePath = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((part, index) => part === right[index])

const opaqueDetail = (origin: Origin): string =>
  origin.kind === 'opaque'
    ? origin.detail
    : origin.kind === 'unresolved'
    ? `unresolved import ${origin.specifier} (${origin.detail})`
    : 'an unreadable hop'

const isExternalUnresolved = (origin: Origin): boolean =>
  origin.kind === 'unresolved' && origin.detail.includes('is not a workspace package and is not installed')

const calleeText = (callee: Expression): string => {
  const node = unwrapExpression(callee)
  if (node.type === 'Identifier') return node.name
  if (node.type === 'MemberExpression') {
    const member = memberNameOf(node)
    if (member === null) return '[...]'
    const object = unwrapExpression(node.object)
    if (object.type === 'Identifier') return `${object.name}.${member}`
    return member
  }
  return 'call'
}

const argumentText = (expression: Expression): string => {
  const node = unwrapExpression(expression)
  if (node.type === 'Identifier') return `\`${node.name}\``
  if (node.type === 'MemberExpression') {
    const member = memberNameOf(node)
    if (member === null) return 'this member expression'
    const object = unwrapExpression(node.object)
    if (object.type === 'Identifier') return `\`${object.name}.${member}\``
  }
  return 'this argument'
}

const directHopFix =
  'import the decision directly from the module that defines it, with no missing export, re-export cycle or computed member access'

const allowedShapesFix = (name: string): string =>
  `write \`yield* Workflow.decide(${name}, command)\` directly in the generator body of a named \`Effect.fn('<name>')\`, or pass \`decide: { workflow: ${name}, command }\` in \`Machine.work\``

const makeDecisionDeclarationChecker = (project: Project): (file: string, declaration: Node) => boolean => {
  const cache = new Map<string, boolean>()
  return (file, declaration) => {
    const value = declaration.type === 'VariableDeclarator'
      ? declaration.init
      : isExpressionNode(declaration)
      ? declaration
      : null
    if (value === null) return false
    const init = unwrapExpression(value)
    const key = `${file}#${String(init.start)}`
    const cached = cache.get(key)
    if (cached !== undefined) return cached
    cache.set(key, false)
    const loaded = project.loadModel(file)
    if (!loaded.ok) return false
    const found = init.type === 'CallExpression' && isDecisionConstructorCall(loaded.model, init)
    cache.set(key, found)
    return found
  }
}

const isDecisionValueOrigin = (
  origin: Origin,
  isDecisionDeclaration: (file: string, declaration: Node) => boolean,
): boolean =>
  origin.kind === 'declaration' && origin.path.length === 0 &&
  isDecisionDeclaration(origin.file, origin.declaration)

const makeNamespaceDecisionChecker = (
  project: Project,
  isDecisionDeclaration: (file: string, declaration: Node) => boolean,
): (file: string) => boolean => {
  const cache = new Map<string, boolean>()
  const holds = (file: string, seen: ReadonlySet<string>): boolean => {
    const cached = cache.get(file)
    if (cached !== undefined) return cached
    if (seen.has(file)) return false
    const loaded = project.loadModel(file)
    if (!loaded.ok) return false
    const model = loaded.model
    const next = new Set(seen).add(file)
    let found = false
    for (const entry of model.exports) {
      if (entry.kind === 'star' || entry.kind === 'namespace') {
        const resolved = project.resolver.resolve(entry.source, model.file)
        if (resolved.kind === 'workspace' && holds(resolved.file, next)) {
          found = true
          break
        }
        continue
      }
      const origin = model.resolveExportOrigin(entry.exportedName)
      if (isDecisionValueOrigin(origin, isDecisionDeclaration)) {
        found = true
        break
      }
      if (origin.kind === 'module-namespace' && holds(origin.file, next)) {
        found = true
        break
      }
    }
    cache.set(file, found)
    return found
  }
  return (file) => holds(file, new Set())
}

const originOfImportedName = (
  project: Project,
  model: ModuleModel,
  source: string,
  importedName: string,
): Origin => {
  const resolved = project.resolver.resolve(source, model.file)
  if (resolved.kind === 'library') {
    return { kind: 'library', packageName: resolved.packageName, subpath: resolved.subpath, path: [importedName] }
  }
  if (resolved.kind === 'external') return { kind: 'external', packageName: resolved.packageName }
  if (resolved.kind === 'unresolved') {
    return { kind: 'unresolved', specifier: source, detail: resolved.reason }
  }
  const loaded = project.loadModel(resolved.file)
  if (!loaded.ok) return { kind: 'opaque', detail: loaded.message }
  const origin = loaded.model.resolveExportOrigin(importedName)
  if (origin.kind === 'missing') return { kind: 'opaque', detail: `module ${source} has no export ${importedName}` }
  if (origin.kind === 'unresolved') return { kind: 'opaque', detail: `hop from ${source}: ${origin.detail}` }
  return origin
}

const checkRenames = (
  project: Project,
  model: ModuleModel,
  isDecisionDeclaration: (file: string, declaration: Node) => boolean,
  report: (node: Node, rule: RuleId, found: string, fix: string) => void,
): void => {
  for (const binding of model.imports) {
    if (binding.importKind !== 'named') continue
    const importedName = binding.importedName
    if (importedName === null || importedName === binding.localName) continue
    const origin = originOfImportedName(project, model, binding.source, importedName)
    if (isDecisionValueOrigin(origin, isDecisionDeclaration)) {
      const name = origin.kind === 'declaration' ? origin.name : importedName
      report(
        binding.node,
        'decision-call',
        `decision \`${name}\` is renamed to \`${binding.localName}\` on import`,
        `import it under its own name \`${name}\` so every reference stays uniform`,
      )
      continue
    }
    if (isDecideFnOrigin(origin)) {
      report(
        binding.node,
        'decision-call',
        `\`Workflow.decide\` is renamed to \`${binding.localName}\` on import`,
        "call `yield* Workflow.decide(decision, command)` directly in the body of a named `Effect.fn('<name>')` with no alias",
      )
    }
  }

  for (const entry of model.exports) {
    if (entry.kind === 'star' || entry.kind === 'namespace') continue
    const localName = entry.kind === 'local' ? entry.localName : entry.importedName
    if (entry.exportedName === localName) continue
    const origin = model.resolveExportOrigin(entry.exportedName)
    if (isDecisionValueOrigin(origin, isDecisionDeclaration)) {
      const name = origin.kind === 'declaration' ? origin.name : localName
      report(
        entry.node,
        'decision-call',
        `decision \`${name}\` is renamed to \`${entry.exportedName}\` on export`,
        `re-export it under its own name \`${name}\``,
      )
      continue
    }
    if (isDecideFnOrigin(origin)) {
      report(
        entry.node,
        'decision-call',
        `\`Workflow.decide\` is renamed to \`${entry.exportedName}\` on export`,
        're-export it under its own name or call `yield* Workflow.decide(decision, command)` directly',
      )
    }
  }
}

const checkModel = (
  project: Project,
  model: ModuleModel,
  isDecisionDeclaration: (file: string, declaration: Node) => boolean,
  namespaceHoldsDecision: (file: string) => boolean,
  findings: Finding[],
): void => {
  const file = project.relativeOf(model.file)
  const testFile = TEST_FILE_PATTERN.test(basename(model.file))
  const effectMachinePackage = project.resolver.packageNameOfFile(model.file) === EFFECT_MACHINE
  const parents = new WeakMap<Node, Node>()

  const collectParents = (node: Node): void => {
    for (const child of childNodesOf(node)) {
      parents.set(child, node)
      collectParents(child)
    }
  }
  collectParents(model.program)

  const report = (node: Node, rule: RuleId, found: string, fix: string): void => {
    const position = model.positionAt(node.start)
    findings.push({ file, line: position.line, column: position.column, rule, found, fix })
  }

  const parentOf = (node: Node): Node | undefined => parents.get(node)

  const climbParens = (node: Node): Node => {
    let current = node
    for (;;) {
      const parent = parentOf(current)
      if (parent?.type === 'ParenthesizedExpression' && parent.expression === current) current = parent
      else return current
    }
  }

  const effectiveParent = (node: Node): Node | undefined => parentOf(climbParens(node))

  const callCalleeOf = (node: Node): CallExpression | undefined => {
    const parent = effectiveParent(node)
    if (parent?.type !== 'CallExpression') return undefined
    return parent.callee === climbParens(node) ? parent : undefined
  }

  const isDecisionBase = (origin: Origin): boolean =>
    origin.kind === 'declaration' && isDecisionDeclaration(origin.file, origin.declaration)

  const isDecisionValue = (origin: Origin): boolean => isDecisionValueOrigin(origin, isDecisionDeclaration)

  const isInsideTypeQuery = (node: Node): boolean => {
    let current = parentOf(node)
    while (current?.type === 'TSQualifiedName') current = parentOf(current)
    return current?.type === 'TSTypeQuery'
  }

  const isPlainNamespaceMemberObject = (node: Node): boolean => {
    const top = climbParens(node)
    const parent = parentOf(top)
    return parent?.type === 'MemberExpression' && parent.object === top && !parent.computed
  }

  const originOfIdentifierNode = (node: Node): Origin | null => {
    if (!isExpressionNode(node) || node.type !== 'Identifier') return null
    return model.originOfExpression(node)
  }

  const workflowTypeNameOf = (identifier: Node): string | null => {
    if (identifier.type !== 'Identifier') return null
    const isWorkflowType = (name: string): boolean => name === 'MadeWorkflow' || name === 'WorkflowBrand'
    const parent = parentOf(identifier)
    if (
      parent?.type === 'TSQualifiedName' && parent.right === identifier && isWorkflowType(identifier.name)
    ) {
      let left: Node = parent.left
      while (left.type === 'TSQualifiedName') left = left.left
      if (left.type === 'Identifier' && model.bindingOf(left) !== null) {
        const origin = originOfIdentifierNode(left)
        if (origin?.kind === 'library' && origin.packageName === EFFECT_MACHINE && origin.path.length === 0) {
          return identifier.name
        }
      }
    }
    if (model.bindingOf(identifier) === null) return null
    const origin = originOfIdentifierNode(identifier)
    if (origin === null) return null
    if (
      origin.kind === 'library' && origin.packageName === EFFECT_MACHINE && origin.path.length === 1 &&
      isWorkflowType(origin.path[0] ?? '')
    ) return origin.path[0] ?? null
    return null
  }

  const isDirectTopLevelConstInit = (call: CallExpression): boolean => {
    const top = climbParens(call)
    const declarator = parentOf(top)
    if (declarator?.type !== 'VariableDeclarator' || declarator.init !== top) return false
    if (declarator.id.type !== 'Identifier') return false
    const declaration = parentOf(declarator)
    if (declaration?.type !== 'VariableDeclaration' || declaration.kind !== 'const') return false
    const holder = parentOf(declaration)
    return holder?.type === 'Program' ||
      (holder?.type === 'ExportNamedDeclaration' && holder.declaration === declaration &&
        parentOf(holder)?.type === 'Program')
  }

  const isKnownDecisionExpression = (expression: Expression): boolean =>
    isDecisionValueOrigin(model.originOfExpression(expression), isDecisionDeclaration)

  const opaqueReferenceRelevant = (identifier: Node, origin: Origin): boolean => {
    if (origin.kind !== 'opaque' || !origin.detail.startsWith('rest destructuring keeps ')) return true
    const declaration = model.declaringNodeOf(identifier)
    if (declaration?.type !== 'VariableDeclarator' || declaration.init === null) return true
    const base = model.originOfExpression(declaration.init)
    return base.kind !== 'declaration' || isDecisionBase(base)
  }

  const decisionNameOf = (origin: Origin): string => origin.kind === 'declaration' ? origin.name : 'decision'

  const nearestFunctionOf = (node: Node): OxcFunction | ArrowFunctionExpression | undefined => {
    let current = parentOf(node)
    while (current !== undefined) {
      if (isFunctionNode(current)) return current
      current = parentOf(current)
    }
    return undefined
  }

  const namedEffectFnGeneratorOf = (fn: Node): boolean => {
    const outer = parentOf(fn)
    if (outer?.type !== 'CallExpression') return false
    const args: readonly Node[] = outer.arguments
    const index = args[0] === fn ? 0 : args[1] === fn ? 1 : -1
    if (index < 0 || index > 1) return false
    if (index === 1 && args[0]?.type !== 'ObjectExpression') return false
    const inner = outer.callee
    if (inner.type !== 'CallExpression') return false
    if (!isEffectFnOrigin(model.originOfExpression(inner.callee))) return false
    const nameArg = inner.arguments[0]
    if (nameArg === undefined || nameArg.type === 'SpreadElement') return false
    const name = staticStringValue(nameArg)
    return name !== null && name.trim() !== ''
  }

  const checkWorkflowDecideDestructuring = (declarator: Node): void => {
    if (declarator.type !== 'VariableDeclarator' || declarator.init === null) return
    if (declarator.id.type === 'Identifier') return
    const initOrigin = model.originOfExpression(declarator.init)
    if (initOrigin.kind !== 'library' || initOrigin.packageName !== EFFECT_MACHINE) return
    for (const entry of patternEntriesOf(declarator.id)) {
      if (entry.rest) continue
      if (!DECIDE_FN_PATHS.some((path) => samePath(path, [...initOrigin.path, ...entry.path]))) continue
      const localName = entry.node.type === 'Identifier' ? entry.node.name : entry.path.join('.')
      report(
        entry.node,
        'decision-call',
        `\`Workflow.decide\` is aliased as \`${localName}\` by destructuring`,
        "call `yield* Workflow.decide(decision, command)` directly in the body of a named `Effect.fn('<name>')` with no alias",
      )
    }
  }

  const allowedWorkflowDecideCall = (call: CallExpression): boolean => {
    if (call.arguments.length !== 2) return false
    if (call.arguments.some((argument) => argument.type === 'SpreadElement')) return false
    const top = climbParens(call)
    const parent = parentOf(top)
    if (parent?.type !== 'YieldExpression' || !parent.delegate || parent.argument !== top) return false
    const fn = nearestFunctionOf(parent)
    if (fn === undefined || fn.type !== 'FunctionExpression' || !fn.generator) return false
    return namedEffectFnGeneratorOf(fn)
  }

  const allowedDecideMemberCall = (member: MemberExpression): boolean => {
    if (member.computed) return false
    if (memberNameOf(member) !== 'decide') return false
    if (!testFile && !effectMachinePackage) return false
    const call = callCalleeOf(member)
    if (call === undefined) return false
    if (call.arguments.length !== 1 || call.arguments[0]?.type === 'SpreadElement') return false
    const wrapper = parentOf(climbParens(call))
    if (
      wrapper?.type === 'CallExpression' &&
      wrapper.arguments.some((argument) => argument === climbParens(call)) &&
      isEffectFromResultOrigin(model.originOfExpression(wrapper.callee))
    ) return false
    return true
  }

  const allowedDecisionPosition = (node: Node): boolean => {
    const top = climbParens(node)
    const parent = parentOf(top)
    if (parent === undefined) return false
    if (parent.type === 'CallExpression' && parent.arguments[0] === top) {
      return isDecideFnOrigin(model.originOfExpression(parent.callee))
    }
    if (parent.type === 'Property' && parent.value === top) {
      if (propertyKeyNameOf(parent.key, parent.computed) !== 'workflow') return false
      const object = parentOf(parent)
      if (object?.type !== 'ObjectExpression') return false
      const decideProperty = parentOf(object)
      if (decideProperty?.type !== 'Property' || decideProperty.value !== object) return false
      if (propertyKeyNameOf(decideProperty.key, decideProperty.computed) !== 'decide') return false
      const options = parentOf(decideProperty)
      if (options?.type !== 'ObjectExpression') return false
      const call = parentOf(options)
      if (call?.type !== 'CallExpression' || call.arguments[1] !== options) return false
      return isMachineWorkOrigin(model.originOfExpression(call.callee))
    }
    return false
  }

  const describeDecisionRefusal = (node: Node, name: string): { readonly found: string; readonly fix: string } => {
    const top = climbParens(node)
    const parent = parentOf(top)
    if (parent?.type === 'CallExpression' && parent.callee === top) {
      return {
        found: `decision \`${name}\` is called directly as \`${calleeText(parent.callee)}(command)\``,
        fix: allowedShapesFix(name),
      }
    }
    if (parent?.type === 'CallExpression' && parent.arguments.some((argument) => argument === top)) {
      const index = parent.arguments.findIndex((argument) => argument === top)
      if (isDecideFnOrigin(model.originOfExpression(parent.callee))) {
        return {
          found: `decision \`${name}\` is passed to \`${calleeText(parent.callee)}(...)\` as argument ${
            String(index + 1)
          } instead of the first`,
          fix: `write \`yield* Workflow.decide(${name}, command)\` with the decision first`,
        }
      }
      return {
        found: `decision \`${name}\` is passed as an argument to \`${calleeText(parent.callee)}(...)\``,
        fix:
          `pass \`${name}\` only as the first argument of \`Workflow.decide(${name}, command)\` or as \`decide.workflow\` of \`Machine.work\``,
      }
    }
    if (parent?.type === 'NewExpression' && parent.arguments.some((argument) => argument === top)) {
      return {
        found: `decision \`${name}\` is passed as an argument to \`new ${calleeText(parent.callee)}(...)\``,
        fix: allowedShapesFix(name),
      }
    }
    if (parent?.type === 'VariableDeclarator' && parent.init === top) {
      if (parent.id.type === 'Identifier') {
        return {
          found: `decision \`${name}\` is aliased as \`${parent.id.name}\``,
          fix: `do not alias \`${name}\`; ${allowedShapesFix(name)}`,
        }
      }
      return {
        found: `decision \`${name}\` is destructured into a local alias`,
        fix: `do not destructure \`${name}\`; ${allowedShapesFix(name)}`,
      }
    }
    if (parent?.type === 'AssignmentPattern' && parent.right === top) {
      return {
        found: `decision \`${name}\` is used as a default parameter`,
        fix: `do not use \`${name}\` as a default value; ${allowedShapesFix(name)}`,
      }
    }
    if (parent?.type === 'PropertyDefinition' && parent.value === top) {
      return {
        found: `decision \`${name}\` is stored in a class field`,
        fix: `do not store \`${name}\` in a class field; ${allowedShapesFix(name)}`,
      }
    }
    if (parent?.type === 'Property' && parent.value === top) {
      return {
        found: `decision \`${name}\` is stored in an object`,
        fix: `do not put \`${name}\` in an object; ${allowedShapesFix(name)}`,
      }
    }
    if (parent?.type === 'ArrayExpression') {
      return {
        found: `decision \`${name}\` is stored in an array`,
        fix: `do not put \`${name}\` in an array; ${allowedShapesFix(name)}`,
      }
    }
    if (parent?.type === 'ReturnStatement' || (parent?.type === 'ArrowFunctionExpression' && parent.body === top)) {
      return {
        found: `decision \`${name}\` is returned from a function`,
        fix: `do not return a decision value; ${allowedShapesFix(name)}`,
      }
    }
    if (parent?.type === 'ExportDefaultDeclaration') {
      return {
        found: `decision \`${name}\` is exported as the default export`,
        fix: `re-export it under its own name \`${name}\``,
      }
    }
    return {
      found: `decision \`${name}\` is used outside the allowed call shapes`,
      fix: allowedShapesFix(name),
    }
  }

  const describeMemberRefusal = (
    member: MemberExpression,
    name: string,
    memberName: string | null,
  ): { readonly found: string; readonly fix: string } => {
    const label = memberName === null ? `${name}[...]` : `${name}.${memberName}`
    const top = climbParens(member)
    const parent = parentOf(top)
    if (memberName === 'decide' && parent?.type === 'CallExpression' && parent.callee === top) {
      const wrapper = parentOf(climbParens(parent))
      if (
        wrapper?.type === 'CallExpression' &&
        wrapper.arguments.some((argument) => argument === climbParens(parent)) &&
        isEffectFromResultOrigin(model.originOfExpression(wrapper.callee))
      ) {
        return {
          found: `decision \`${name}\` is called as \`Effect.fromResult(${calleeText(member)}(command))\``,
          fix:
            `replace it with \`yield* Workflow.decide(${name}, command)\` directly in the generator body of a named \`Effect.fn('<name>')\``,
        }
      }
      return {
        found: `decision \`${name}\` is called as \`${calleeText(member)}(command)\``,
        fix: `move \`${
          calleeText(member)
        }(command)\` into a test file named \`*.test.ts\` or \`*.spec.ts\`, or replace it with \`yield* Workflow.decide(${name}, command)\` directly in the generator body of a named \`Effect.fn('<name>')\``,
      }
    }
    if (memberName === 'decide' && parent?.type === 'VariableDeclarator' && parent.init === top) {
      const alias = parent.id.type === 'Identifier' ? parent.id.name : null
      return {
        found: alias === null
          ? `decision \`${label}\` is destructured or aliased`
          : `decision \`${label}\` is aliased as \`${alias}\``,
        fix:
          `call \`yield* Workflow.decide(${name}, command)\` directly in the generator body of a named \`Effect.fn('<name>')\` with no alias`,
      }
    }
    if (memberName === 'decide') {
      return {
        found: `decision \`${label}\` is used as a value`,
        fix:
          `call \`yield* Workflow.decide(${name}, command)\` directly in the generator body of a named \`Effect.fn('<name>')\` with no alias`,
      }
    }
    return {
      found: `decision \`${name}\` is accessed as \`${label}\``,
      fix: allowedShapesFix(name),
    }
  }

  const refuseDecisionValue = (node: Node, origin: Origin): void => {
    const name = decisionNameOf(origin)
    const refusal = describeDecisionRefusal(node, name)
    report(node, 'decision-call', refusal.found, refusal.fix)
  }

  const refuseOpaque = (node: Node, origin: Origin, shape: string): void => {
    report(
      node,
      'opaque-hop',
      `cannot tell whether ${shape} is a decision: ${opaqueDetail(origin)}`,
      directHopFix,
    )
  }

  const isOpaqueReferenceCandidate = (node: Node): boolean => {
    const top = climbParens(node)
    const parent = parentOf(top)
    if (parent === undefined) return false
    if (parent.type === 'CallExpression' || parent.type === 'NewExpression') {
      return parent.callee === top || parent.arguments.some((argument) => argument === top)
    }
    if (parent.type === 'VariableDeclarator') return parent.init === top
    if (parent.type === 'ReturnStatement') return parent.argument === top
    if (parent.type === 'ArrowFunctionExpression') return parent.body === top
    if (parent.type === 'Property') return parent.value === top
    if (parent.type === 'ArrayExpression') return true
    if (parent.type === 'PropertyDefinition') return parent.value === top
    if (parent.type === 'AssignmentPattern') return parent.right === top
    if (parent.type === 'ExportDefaultDeclaration') return parent.declaration === top
    if (parent.type === 'YieldExpression') return parent.argument === top
    return parent.type === 'SpreadElement'
  }

  const handleMember = (member: MemberExpression): boolean => {
    const origin = model.originOfExpression(member)
    const objectOrigin = model.originOfExpression(member.object)
    const memberName = memberNameOf(member)
    const objectIsDecision = isDecisionBase(objectOrigin)

    if (objectIsDecision) {
      if (allowedDecideMemberCall(member)) return true
      const name = decisionNameOf(objectOrigin)
      if (memberName === null) {
        report(
          member,
          'opaque-hop',
          `computed member access on decision \`${name}\` cannot be checked`,
          `access the decision by its plain member name, for example \`${name}.decide(command)\` in a test file`,
        )
        return true
      }
      const refusal = describeMemberRefusal(member, name, memberName)
      report(member, 'decision-call', refusal.found, refusal.fix)
      return true
    }

    if (isDecisionValue(origin)) {
      if (allowedDecisionPosition(member)) return true
      refuseDecisionValue(member, origin)
      return true
    }

    if (isDecideFnOrigin(origin)) {
      if (member.computed) {
        report(
          member,
          'opaque-hop',
          'computed member access on `Workflow.decide` cannot be checked',
          'write `Workflow.decide(decision, command)` with a plain member name',
        )
        return true
      }
      handleDecideReference(member)
      return true
    }

    if (origin.kind === 'opaque' || origin.kind === 'unresolved') {
      if (memberName !== null && BOUNDARY_CONSTRUCTOR_MEMBERS.has(memberName)) return true
      if (isExternalUnresolved(origin)) return false
      const shape = memberName === null ? 'this computed member access' : `\`${calleeText(member)}\``
      const detail = objectOrigin.kind === 'module-namespace' && memberName === null
        ? 'computed member access on a module namespace'
        : opaqueDetail(origin)
      report(
        member,
        'opaque-hop',
        `cannot tell whether ${shape} is a decision: ${detail}`,
        directHopFix,
      )
      return true
    }

    return false
  }

  const describeBadDecideContext = (node: Node): string => {
    const call = callCalleeOf(node)
    if (call === undefined) {
      const parent = effectiveParent(node)
      if (parent?.type === 'VariableDeclarator' && parent.init === climbParens(node)) {
        return parent.id.type === 'Identifier' ? `aliased as \`${parent.id.name}\`` : 'destructured or aliased'
      }
      return 'used as a value'
    }
    if (call.arguments.length !== 2) {
      return `called with ${String(call.arguments.length)} argument(s) instead of \`(decision, command)\``
    }
    if (call.arguments.some((argument) => argument.type === 'SpreadElement')) {
      return 'called with a spread argument'
    }
    const topCall = climbParens(call)
    const yieldParent = parentOf(topCall)
    if (yieldParent?.type !== 'YieldExpression' || !yieldParent.delegate || yieldParent.argument !== topCall) {
      const fn = nearestFunctionOf(call)
      if (fn !== undefined) {
        const fnParent = parentOf(fn)
        if (fnParent?.type === 'CallExpression' && fnParent.arguments.some((argument) => argument === fn)) {
          const calleeOrigin = model.originOfExpression(fnParent.callee)
          if (isEffectMemberOrigin(calleeOrigin, 'suspend')) return 'called inside `Effect.suspend`'
          if (isEffectMemberOrigin(calleeOrigin, 'gen')) return 'called inside a nested `Effect.gen`'
        }
        if (fn.type === 'FunctionDeclaration' || (fn.type === 'FunctionExpression' && fn.id !== null)) {
          return `called in helper \`${fn.id?.name ?? 'anonymous'}\``
        }
        if (fn.type === 'ArrowFunctionExpression') return 'called inside an arrow function callback or helper'
      }
      return 'called without `yield*` directly in a generator body'
    }
    const fn = nearestFunctionOf(yieldParent)
    if (fn === undefined) return 'called outside a function'
    const outer = parentOf(fn)
    if (outer?.type === 'CallExpression' && outer.arguments[0] === fn) {
      const callee = outer.callee
      if (callee.type === 'CallExpression') {
        const innerOrigin = model.originOfExpression(callee.callee)
        if (isEffectFnOrigin(innerOrigin)) {
          const nameArg = callee.arguments[0]
          const name = nameArg === undefined || nameArg.type === 'SpreadElement' ? null : staticStringValue(nameArg)
          if (name === null || name.trim() === '') return 'called inside an unnamed `Effect.fn`'
        }
        if (isEffectMemberOrigin(innerOrigin, 'gen')) return 'called inside a nested `Effect.gen`'
      } else if (isEffectFnOrigin(model.originOfExpression(callee))) {
        return 'called inside an unnamed `Effect.fn`'
      } else if (isEffectMemberOrigin(model.originOfExpression(callee), 'gen')) {
        return 'called inside a nested `Effect.gen`'
      }
    }
    if (fn.type === 'ArrowFunctionExpression') return 'called inside an arrow function callback'
    if (fn.type === 'FunctionDeclaration' || (fn.type === 'FunctionExpression' && fn.id !== null)) {
      const name = fn.id?.name
      return name === undefined ? 'called in a helper function' : `called in helper \`${name}\``
    }
    if (fn.type === 'FunctionExpression' && fn.generator) {
      let ancestor = parentOf(fn)
      while (ancestor !== undefined) {
        if (ancestor.type === 'CallExpression') {
          const ancestorCalleeOrigin = model.originOfExpression(ancestor.callee)
          if (isEffectMemberOrigin(ancestorCalleeOrigin, 'suspend')) return 'called inside `Effect.suspend`'
          if (isEffectMemberOrigin(ancestorCalleeOrigin, 'gen')) return 'called inside a nested `Effect.gen`'
          break
        }
        ancestor = parentOf(ancestor)
      }
    }
    return "called outside the generator body of a named `Effect.fn('<name>')`"
  }

  const handleDecideReference = (node: Node): void => {
    const call = callCalleeOf(node)
    if (call !== undefined && allowedWorkflowDecideCall(call)) {
      const first = call.arguments[0]
      if (first !== undefined && first.type !== 'SpreadElement' && !isKnownDecisionExpression(first)) {
        const hasDecisionLater = call.arguments.slice(1).some((argument) =>
          argument.type !== 'SpreadElement' && isKnownDecisionExpression(argument)
        )
        if (!hasDecisionLater) {
          const origin = model.originOfExpression(first)
          const detail = origin.kind === 'unknown'
            ? 'it is a parameter or an unresolved value'
            : origin.kind === 'declaration'
            ? `\`${origin.name}\` is not made by \`Workflow.make\``
            : origin.kind === 'opaque' || origin.kind === 'unresolved'
            ? opaqueDetail(origin)
            : 'it does not resolve to a decision'
          report(
            first,
            'decision-call',
            `\`Workflow.decide\` first argument ${argumentText(first)} is not a known decision: ${detail}`,
            'pass a decision declared as `const name = Workflow.make(...)` directly as the first argument',
          )
        }
      }
      return
    }
    const context = describeBadDecideContext(node)
    report(
      node,
      'decision-call',
      `\`Workflow.decide\` is ${context}`,
      "move `yield* Workflow.decide(decision, command)` directly into the generator body of a named `Effect.fn('<name>')` with no alias",
    )
  }

  const handleIdentifier = (identifier: Node): void => {
    if (!isExpressionNode(identifier) || identifier.type !== 'Identifier') return
    const workflowTypeName = workflowTypeNameOf(identifier)
    if (workflowTypeName !== null && !effectMachinePackage) {
      report(
        identifier,
        'decision-call',
        `\`${workflowTypeName}\` is a workflow type that cannot be named in an annotation outside \`@systemfsoftware/effect-machine\``,
        'use the decision value returned by `Workflow.make(...)` instead of naming its type',
      )
      return
    }
    if (model.bindingOf(identifier) === null) return
    if (isInsideTypeQuery(identifier)) return
    const origin = model.originOfExpression(identifier)
    if (origin.kind === 'module-namespace') {
      if (!isPlainNamespaceMemberObject(identifier) && namespaceHoldsDecision(origin.file)) {
        report(
          identifier,
          'opaque-hop',
          `module namespace \`${identifier.name}\` holds a decision and is used as a value`,
          `import the decision directly from the module that defines it, or access one as a plain \`${identifier.name}.<name>\` member`,
        )
        return
      }
    }
    if (isDecisionBase(origin)) {
      if (isDecisionValue(origin)) {
        if (!allowedDecisionPosition(identifier)) refuseDecisionValue(identifier, origin)
        return
      }
      const name = decisionNameOf(origin)
      const path = origin.kind === 'declaration' ? origin.path.join('.') : ''
      const label = `${name}.${path}`
      const call = callCalleeOf(identifier)
      report(
        identifier,
        'decision-call',
        call === undefined
          ? `decision \`${name}\` member \`${label}\` is used as a value`
          : `decision \`${name}\` member \`${label}\` is called as \`${calleeText(call.callee)}(command)\``,
        `call \`yield* Workflow.decide(${name}, command)\` directly in the generator body of a named \`Effect.fn('<name>')\` with no alias`,
      )
      return
    }
    if (isDecideFnOrigin(origin)) {
      handleDecideReference(identifier)
      return
    }
    if (origin.kind === 'opaque' || origin.kind === 'unresolved') {
      if (isExternalUnresolved(origin)) return
      if (!opaqueReferenceRelevant(identifier, origin)) return
      if (!isOpaqueReferenceCandidate(identifier)) return
      const call = callCalleeOf(identifier)
      const shape = call === undefined ? 'this reference' : `this call \`${calleeText(call.callee)}(...)\``
      refuseOpaque(identifier, origin, shape)
    }
  }

  const handleImportExpression = (node: Node): void => {
    if (node.type !== 'ImportExpression') return
    const source = node.source
    const specifier = staticStringValue(source)
    if (specifier === null) {
      report(
        node,
        'opaque-hop',
        'dynamic import with a non-literal specifier cannot be checked for decisions',
        'import the module with a string literal specifier so the decision it may export can be followed',
      )
      return
    }
    const origin = model.originOfExpression(node)
    if ((origin.kind === 'unresolved' || origin.kind === 'opaque') && !isExternalUnresolved(origin)) {
      report(
        node,
        'opaque-hop',
        `cannot follow dynamic import \`${specifier}\` for decisions: ${opaqueDetail(origin)}`,
        'import a module that exists and exports the decision directly',
      )
    }
  }

  const visit = (node: Node): void => {
    if (node.type === 'CallExpression') {
      if (
        !testFile && isDecisionConstructorCall(model, node) && !isDirectTopLevelConstInit(node)
      ) {
        report(
          node,
          'decision-call',
          `\`${calleeText(node.callee)}(...)\` must be the direct initialiser of a top-level \`const\``,
          'write `export const decision = Workflow.make(...)` at the top level of its own file',
        )
      }
    }
    if (node.type === 'ImportExpression') {
      handleImportExpression(node)
      return
    }
    if (node.type === 'MemberExpression') {
      if (handleMember(node)) return
      for (const child of childNodesOf(node)) visit(child)
      return
    }
    if (node.type === 'Identifier') {
      handleIdentifier(node)
      return
    }
    if (node.type === 'VariableDeclarator') checkWorkflowDecideDestructuring(node)
    for (const child of childNodesOf(node)) visit(child)
  }

  checkRenames(project, model, isDecisionDeclaration, report)
  visit(model.program)
}

export const decisionCallRule: Rule = {
  id: 'decision-call',
  check(context) {
    const findings: Finding[] = []
    const isDecisionDeclaration = makeDecisionDeclarationChecker(context.project)
    const namespaceHoldsDecision = makeNamespaceDecisionChecker(context.project, isDecisionDeclaration)
    for (const model of context.files) {
      checkModel(context.project, model, isDecisionDeclaration, namespaceHoldsDecision, findings)
    }
    return findings
  },
}

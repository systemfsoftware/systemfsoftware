import type { ArrowFunctionExpression, CallExpression, Class, Expression, Function, Node } from 'oxc-parser'
import { childNodesOf, memberNameOf, propertyKeyNameOf, unwrapExpression, walk } from './ast.js'
import { collectNames, type ModelLoader, type ModuleModel, type Origin } from './model.js'

export type BoundaryKind = 'decision' | 'machine' | 'service' | 'layer' | 'table'

export interface BoundaryInstance {
  readonly kind: BoundaryKind
  readonly name: string
  readonly node: Node
}

export interface OpaqueHit {
  readonly node: Node
  readonly detail: string
}

export interface BoundaryScan {
  readonly boundaries: readonly BoundaryInstance[]
  readonly opaque: readonly OpaqueHit[]
}

/**
 * What a library name or a call of it stands for. The first five are boundaries; a `layer-consumer`
 * takes a layer and returns something else; the rest only make a constructor, so calling their result
 * is the boundary.
 */
type Construct = BoundaryKind | 'layer-consumer' | 'service-factory' | 'table-factory' | 'schema'

const TABLES = new Set(['pgTable', 'mysqlTable', 'sqliteTable', 'singlestoreTable', 'gelTable'])
const TABLE_FACTORIES = new Set(Array.from(TABLES, (table) => `${table}Creator`))
const SCHEMAS = new Set(['pgSchema', 'mysqlSchema', 'singlestoreSchema', 'gelSchema'])
const LAYER_CONSUMERS = new Set([
  'build',
  'buildWithMemoMap',
  'buildWithScope',
  'forkMemoMap',
  'forkMemoMapUnsafe',
  'isLayer',
  'launch',
  'makeMemoMap',
  'makeMemoMapUnsafe',
])

const libraryConstructOf = (origin: Extract<Origin, { kind: 'library' }>): Construct | null => {
  const { packageName, subpath, path } = origin
  const name = path.join('.')
  if (packageName === '@systemfsoftware/effect-machine') {
    if (name === 'Workflow.make') return 'decision'
    if (name === 'Machine.make') return 'machine'
    return name === 'Machine.Service' ? 'service-factory' : null
  }
  if (packageName === 'effect') {
    if (subpath === 'workflow' && name === 'Workflow.make') return 'machine'
    if (subpath === 'workflow/Workflow' && name === 'make') return 'machine'
    if ((subpath === '' && name === 'Context.Service') || (subpath === 'Context' && name === 'Service')) {
      return 'service-factory'
    }
    const member = subpath === '' && path[0] === 'Layer' ? path[1] : subpath === 'Layer' ? path[0] : undefined
    if (member === undefined) return null
    return LAYER_CONSUMERS.has(member) ? 'layer-consumer' : 'layer'
  }
  const [first, second] = path.at(-1) === 'withRLS' ? path.slice(-2) : path.slice(-1)
  if (first === undefined) return null
  if (TABLES.has(first)) return 'table'
  if (second !== undefined) return null
  if (TABLE_FACTORIES.has(first)) return 'table-factory'
  return SCHEMAS.has(first) ? 'schema' : null
}

const isFunctionValue = (node: Node): node is Function | ArrowFunctionExpression =>
  node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' ||
  node.type === 'ArrowFunctionExpression'

const isClass = (node: Node): node is Class => node.type === 'ClassDeclaration' || node.type === 'ClassExpression'

const returnsOf = (fn: Function | ArrowFunctionExpression): readonly Expression[] => {
  if (fn.body === null) return []
  if (fn.body.type !== 'BlockStatement') return [fn.body]
  const returns: Expression[] = []
  walk(fn.body, (node) => {
    if (isFunctionValue(node) || isClass(node)) return false
    if (node.type === 'ReturnStatement' && node.argument !== null) returns.push(node.argument)
    return true
  })
  return returns
}

// The only TypeScript-specific nodes that hold code that runs; every other one is a type.
const RUNTIME_TS = new Set([
  'TSAsExpression',
  'TSEnumBody',
  'TSEnumDeclaration',
  'TSEnumMember',
  'TSExportAssignment',
  'TSInstantiationExpression',
  'TSModuleBlock',
  'TSModuleDeclaration',
  'TSNonNullExpression',
  'TSParameterProperty',
  'TSSatisfiesExpression',
  'TSTypeAssertion',
])

const WRAPPERS = new Set([
  'ParenthesizedExpression',
  'TSAsExpression',
  'TSNonNullExpression',
  'TSSatisfiesExpression',
  'TSTypeAssertion',
])

/** The name a node gives to what is written inside it, for the finding's list. */
const ownNameOf = (node: Node): string | null => {
  if (node.type === 'VariableDeclarator') {
    const names: string[] = []
    collectNames(node.id, names)
    const list = names.join(', ')
    return node.id.type === 'ArrayPattern' ? `[${list}]` : node.id.type === 'ObjectPattern' ? `{ ${list} }` : list
  }
  if (isFunctionValue(node) || isClass(node)) {
    return 'id' in node && node.id !== null ? node.id.name : null
  }
  if (node.type === 'Property' || node.type === 'MethodDefinition' || node.type === 'PropertyDefinition') {
    return propertyKeyNameOf(node.key, node.computed) ?? '[computed]'
  }
  return node.type === 'ExportDefaultDeclaration' && ownNameOf(node.declaration) === null ? 'default' : null
}

interface Found extends BoundaryInstance {
  /** The declarator or function this layer is the value of, when there is one. */
  readonly declaredBy: Node | null
}

interface Reference {
  readonly to: Node
  /** The index of the layer the reference stands inside, when it stands inside one. */
  readonly within: number | null
}

/**
 * The layers that are part of another layer: unexported, used, and used only inside layers that
 * are themselves counted or part of a counted one.
 */
const absorbedLayers = (
  found: readonly Found[],
  references: readonly Reference[],
  exported: ReadonlySet<Node>,
): ReadonlySet<number> => {
  const owners = new Map<number, Set<number | null>>()
  found.forEach((boundary, index) => {
    if (boundary.kind !== 'layer' || boundary.declaredBy === null || exported.has(boundary.declaredBy)) return
    const users = references.filter((ref) => ref.to === boundary.declaredBy && ref.within !== index)
    if (users.length > 0) owners.set(index, new Set(users.map((ref) => ref.within)))
  })
  const counted = new Set<number | null>(found.map((_, index) => index).filter((index) => !owners.has(index)))
  const absorbed = new Set<number>()
  let grew = true
  while (grew) {
    grew = false
    for (const [index, users] of owners) {
      if (absorbed.has(index) || ![...users].every((user) => counted.has(user))) continue
      absorbed.add(index)
      counted.add(index)
      grew = true
    }
  }
  return absorbed
}

export class BoundaryAnalyzer {
  private readonly loader: ModelLoader
  private readonly inProgress = new Set<Node>()

  constructor(loader: ModelLoader) {
    this.loader = loader
  }

  private modelOf(file: string): ModuleModel | null {
    const loaded = this.loader.loadModel(file)
    return loaded.ok ? loaded.model : null
  }

  private guarded<A>(node: Node, fallback: A, run: () => A): A {
    if (this.inProgress.has(node)) return fallback
    this.inProgress.add(node)
    const result = run()
    this.inProgress.delete(node)
    return result
  }

  /** What calling this makes. A call of a call is judged by the factory the inner one returned. */
  private constructOf(model: ModuleModel, call: CallExpression): Construct | null {
    const callee = unwrapExpression(call.callee)
    if (callee.type === 'CallExpression') {
      const inner = this.constructOf(model, callee)
      return inner === 'service-factory' ? 'service' : inner === 'table-factory' ? 'table' : null
    }
    if (callee.type === 'MemberExpression' && memberNameOf(callee) === 'table') {
      const object = unwrapExpression(callee.object)
      if (object.type === 'CallExpression' && this.constructOf(model, object) === 'schema') return 'table'
    }
    const origin = model.originOfExpression(callee)
    if (origin.kind === 'library') {
      const construct = libraryConstructOf(origin)
      // `Context.Service<Shape>(key)` makes the service at once; with no argument it returns the factory.
      return construct === 'service-factory' && call.arguments.length > 0 ? 'service' : construct
    }
    if (origin.kind !== 'declaration') return null
    const [member, ...rest] = origin.path
    if (rest.length > 0) return null
    if (member === 'layer') return this.isServiceDeclaration(origin) ? 'layer' : null
    const made = this.factoryOf(origin)
    if (member === 'table') return made === 'schema' ? 'table' : null
    if (member !== undefined) return null
    return made === 'service-factory' ? 'service' : made === 'table-factory' ? 'table' : null
  }

  /** The factory a declaration holds, such as `const table = pgTableCreator(prefix)`. */
  private factoryOf(origin: Extract<Origin, { kind: 'declaration' }>): Construct | null {
    const { declaration } = origin
    const model = this.modelOf(origin.file)
    if (model === null || declaration.type !== 'VariableDeclarator' || declaration.init === null) return null
    const init = unwrapExpression(declaration.init)
    if (init.type !== 'CallExpression') return null
    return this.guarded(declaration, null, () => this.constructOf(model, init))
  }

  private isServiceDeclaration(origin: Extract<Origin, { kind: 'declaration' }>): boolean {
    const { declaration } = origin
    const model = this.modelOf(origin.file)
    if (model === null) return false
    const value = isClass(declaration)
      ? declaration.superClass
      : declaration.type === 'VariableDeclarator'
      ? declaration.init
      : null
    if (value === null) return false
    return this.guarded(declaration, false, () => {
      const expression = unwrapExpression(value)
      if (expression.type === 'CallExpression') return this.constructOf(model, expression) === 'service'
      const base = model.originOfExpression(expression)
      return base.kind === 'declaration' && base.path.length === 0 && this.isServiceDeclaration(base)
    })
  }

  /** Whether an operator of a pipe returns a layer; `null` when it is not a layer operator. */
  private operatorOf(model: ModuleModel, expression: Expression): 'layer' | 'layer-consumer' | null {
    let callee = unwrapExpression(expression)
    while (callee.type === 'CallExpression') callee = unwrapExpression(callee.callee)
    const origin = model.originOfExpression(callee)
    if (origin.kind === 'library') {
      const construct = libraryConstructOf(origin)
      return construct === 'layer' || construct === 'layer-consumer' ? construct : null
    }
    const isServiceLayer = origin.kind === 'declaration' && origin.path.join('.') === 'layer' &&
      this.isServiceDeclaration(origin)
    return isServiceLayer ? 'layer' : null
  }

  private pipesToLayer(model: ModuleModel, subject: Expression, operators: CallExpression['arguments']): boolean {
    for (let index = operators.length - 1; index >= 0; index -= 1) {
      const operator = operators[index]
      if (operator === undefined || operator.type === 'SpreadElement') continue
      const result = this.operatorOf(model, operator)
      if (result !== null) return result === 'layer'
    }
    return this.isLayer(model, subject)
  }

  private callBuildsLayer(model: ModuleModel, call: CallExpression): boolean {
    const direct = this.operatorOf(model, call)
    if (direct !== null) return direct === 'layer'
    const callee = unwrapExpression(call.callee)
    if (callee.type === 'MemberExpression' && memberNameOf(callee) === 'pipe') {
      return this.pipesToLayer(model, callee.object, call.arguments)
    }
    const origin = model.originOfExpression(callee)
    if (origin.kind !== 'library' || origin.packageName !== 'effect' || origin.path.at(-1) !== 'pipe') return false
    const [subject, ...operators] = call.arguments
    return subject !== undefined && subject.type !== 'SpreadElement' && this.pipesToLayer(model, subject, operators)
  }

  /** Whether an expression evaluates to a layer, or is a function that returns one. */
  private isLayer(model: ModuleModel, expression: Expression | Function): boolean {
    if (isFunctionValue(expression)) return returnsOf(expression).some((value) => this.isLayer(model, value))
    const node = unwrapExpression(expression)
    if (node.type === 'CallExpression') return this.callBuildsLayer(model, node)
    if (node.type === 'ConditionalExpression') {
      return this.isLayer(model, node.consequent) || this.isLayer(model, node.alternate)
    }
    if (node.type === 'LogicalExpression') return this.isLayer(model, node.left) || this.isLayer(model, node.right)
    if (node.type === 'Identifier') {
      const declaration = model.declaringNodeOf(node)
      if (declaration === null) return false
      const value = declaration.type === 'VariableDeclarator'
        ? declaration.init
        : isFunctionValue(declaration)
        ? declaration
        : null
      return value !== null && this.guarded(declaration, false, () => this.isLayer(model, value))
    }
    return isFunctionValue(node) && this.isLayer(model, node)
  }

  /**
   * Every boundary written in the file, at any depth: each constructor call is one, and each
   * outermost layer expression is one, however many calls build it.
   */
  boundariesOf(model: ModuleModel): BoundaryScan {
    const found: Found[] = []
    const opaque: OpaqueHit[] = []
    const references: Reference[] = []

    const recordCall = (call: CallExpression, name: string): void => {
      const construct = this.constructOf(model, call)
      if (construct === 'decision' || construct === 'machine' || construct === 'service' || construct === 'table') {
        found.push({ kind: construct, name, node: call, declaredBy: null })
      }
      const callee = unwrapExpression(call.callee)
      if (callee.type === 'CallExpression') return
      const origin = model.originOfExpression(callee)
      if (origin.kind === 'opaque') opaque.push({ node: call, detail: origin.detail })
      if (origin.kind === 'unresolved') {
        opaque.push({ node: call, detail: `cannot follow ${origin.specifier}: ${origin.detail}` })
      }
    }

    const visit = (node: Node, names: readonly string[], layer: number | null, declaredBy: Node | null): void => {
      if (node.type.startsWith('TS') && !RUNTIME_TS.has(node.type)) return
      if (node.type === 'Identifier') {
        const to = model.declaringNodeOf(node)
        if (to !== null) references.push({ to, within: layer })
        return
      }
      const own = ownNameOf(node)
      const inner = own === null ? names : [...names, own]
      const name = inner.join('.') || 'expression'
      let within = layer
      const mayBeLayer = node.type === 'CallExpression' || node.type === 'ConditionalExpression' ||
        node.type === 'LogicalExpression' || isFunctionValue(node)
      if (within === null && mayBeLayer && this.isLayer(model, node)) {
        const owner = node.type === 'FunctionDeclaration' ? node : declaredBy
        within = found.push({ kind: 'layer', name, node, declaredBy: owner }) - 1
      }
      if (node.type === 'CallExpression') recordCall(node, name)
      if (node.type === 'ArrayExpression') {
        const last = inner.at(-1) ?? ''
        node.elements.forEach((element, index) => {
          if (element !== null) visit(element, [...inner.slice(0, -1), `${last}[${String(index)}]`], within, null)
        })
        return
      }
      for (const child of childNodesOf(node)) {
        const value = node.type === 'VariableDeclarator' && child === node.init
          ? node
          : WRAPPERS.has(node.type)
          ? declaredBy
          : null
        visit(child, inner, within, value)
      }
    }

    visit(model.program, [], null, null)

    const exported = new Set(
      model.topDeclarations.filter((declaration) => declaration.exported).map((declaration) =>
        declaration.variable ?? declaration.declarationNode
      ),
    )
    const absorbed = absorbedLayers(found, references, exported)
    return { boundaries: found.filter((_, index) => !absorbed.has(index)), opaque }
  }
}

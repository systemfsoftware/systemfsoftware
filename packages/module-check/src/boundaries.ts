import type { ArrowFunctionExpression, CallExpression, Expression, Function, Node } from 'oxc-parser'
import { childNodesOf, propertyKeyNameOf, unwrapExpression } from './ast.js'
import type { ModelLoader, ModuleModel, Origin, TopDeclaration } from './model.js'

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

const TABLE_CONSTRUCTORS = new Set([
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

type CallVerdict =
  | { readonly kind: BoundaryKind; readonly origin: Origin }
  | { readonly kind: 'opaque'; readonly detail: string }
  | { readonly kind: 'unresolved'; readonly specifier: string; readonly detail: string }
  | { readonly kind: null }

const isFunctionValue = (node: Node): node is Function | ArrowFunctionExpression =>
  node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' ||
  node.type === 'ArrowFunctionExpression'

export class BoundaryAnalyzer {
  private readonly loader: ModelLoader
  private readonly kindsCache = new Map<string, readonly BoundaryKind[]>()
  private readonly inProgress = new Set<string>()

  constructor(loader: ModelLoader) {
    this.loader = loader
  }

  private classifyOrigin(origin: Origin): CallVerdict {
    if (origin.kind === 'opaque') return { kind: 'opaque', detail: origin.detail }
    if (origin.kind === 'unresolved') {
      return { kind: 'unresolved', specifier: origin.specifier, detail: origin.detail }
    }
    if (origin.kind === 'library') {
      const { packageName, subpath, path } = origin
      if (packageName === '@systemfsoftware/effect-machine') {
        if (path.length === 2 && path[0] === 'Workflow' && path[1] === 'make') return { kind: 'decision', origin }
        if (path.length === 2 && path[0] === 'Machine' && path[1] === 'make') return { kind: 'machine', origin }
        if (path.length === 2 && path[0] === 'Machine' && path[1] === 'Service') return { kind: 'service', origin }
        return { kind: null }
      }
      if (packageName === 'effect' && subpath === 'workflow') {
        if (
          (path.length === 2 && path[0] === 'Workflow' && path[1] === 'make') ||
          (path.length === 1 && path[0] === 'make')
        ) return { kind: 'machine', origin }
        return { kind: null }
      }
      if (packageName === 'effect') {
        if (subpath === '' && path.length >= 2 && path[0] === 'Context' && path[1] === 'Service') {
          return { kind: 'service', origin }
        }
        if (subpath === 'Context' && path[0] === 'Service') return { kind: 'service', origin }
        if (subpath === '' && path.length >= 2 && path[0] === 'Layer') return { kind: 'layer', origin }
        if (subpath === 'Layer' && path.length >= 1) return { kind: 'layer', origin }
        return { kind: null }
      }
      if (packageName === 'drizzle-orm') {
        const constructor = path[path.length - 1]
        if (constructor !== undefined && TABLE_CONSTRUCTORS.has(constructor)) return { kind: 'table', origin }
        return { kind: null }
      }
      return { kind: null }
    }
    if (origin.kind === 'declaration') {
      if (origin.path.length === 1 && origin.path[0] === 'layer') {
        if (this.kindsOfDeclaration(origin.file, origin.name).includes('service')) return { kind: 'layer', origin }
      }
      return { kind: null }
    }
    return { kind: null }
  }

  private classifyCall(model: ModuleModel, call: CallExpression): CallVerdict {
    return this.classifyOrigin(model.callRootOrigin(call))
  }

  private collectReturns(fn: Function | ArrowFunctionExpression): readonly Expression[] {
    if (fn.type === 'ArrowFunctionExpression' && fn.body.type !== 'BlockStatement') {
      return [fn.body]
    }
    if (fn.body === null || fn.body.type !== 'BlockStatement') return []
    const returns: Expression[] = []
    const visit = (node: Node): boolean | void => {
      if (
        node !== fn && (isFunctionValue(node) || node.type === 'ClassDeclaration' || node.type === 'ClassExpression')
      ) {
        return false
      }
      if (node.type === 'ReturnStatement' && node.argument !== null) {
        returns.push(node.argument)
        return false
      }
      return true
    }
    const walkBody = (node: Node): void => {
      if (visit(node) === false) return
      for (const child of childNodesOf(node)) walkBody(child)
    }
    for (const statement of fn.body.body) walkBody(statement)
    return returns
  }

  private layerValueOf(model: ModuleModel, expression: Expression, visiting: Set<string> = new Set()): boolean {
    const node = unwrapExpression(expression)
    if (node.type === 'CallExpression') {
      const verdict = this.classifyCall(model, node)
      return verdict.kind === 'layer'
    }
    if (node.type === 'ConditionalExpression') {
      return this.layerValueOf(model, node.consequent, visiting) || this.layerValueOf(model, node.alternate, visiting)
    }
    if (node.type === 'LogicalExpression') {
      return this.layerValueOf(model, node.left, visiting) || this.layerValueOf(model, node.right, visiting)
    }
    if (node.type === 'Identifier') {
      const binding = model.bindingOf(node)
      if (binding?.kind !== 'top') return false
      const key = `${model.file}#${binding.name}`
      if (visiting.has(key)) return false
      const declarations = model.declarationsNamed(binding.name)
      const next = new Set(visiting).add(key)
      for (const declaration of declarations) {
        if (declaration.init !== null && declaration.variable !== null) {
          if (this.layerValueOf(model, declaration.init, next)) return true
        }
      }
      return false
    }
    if (isFunctionValue(node)) {
      return this.collectReturns(node).some((returned) => this.layerValueOf(model, returned, visiting))
    }
    return false
  }

  private functionReturnsLayerOf(model: ModuleModel, fn: Function | ArrowFunctionExpression): boolean {
    return this.collectReturns(fn).some((returned) => this.layerValueOf(model, returned))
  }

  private declarationKinds(model: ModuleModel, declaration: TopDeclaration): readonly BoundaryKind[] {
    const kinds: BoundaryKind[] = []
    if (declaration.kind === 'class') {
      const node = declaration.declarationNode
      if (node.type === 'ClassDeclaration' || node.type === 'ClassExpression') {
        if (node.superClass !== null) {
          const superClass = unwrapExpression(node.superClass)
          if (superClass.type === 'CallExpression' && this.classifyCall(model, superClass).kind === 'service') {
            kinds.push('service')
          }
        }
        for (const element of node.body.body) {
          if (
            element.type === 'PropertyDefinition' && element.static && element.value !== null &&
            this.layerValueOf(model, element.value)
          ) {
            kinds.push('layer')
          }
          if (
            element.type === 'MethodDefinition' && element.static && element.kind !== 'constructor' &&
            isFunctionValue(element.value) && this.functionReturnsLayerOf(model, element.value)
          ) {
            kinds.push('layer')
          }
        }
      }
      return kinds
    }
    if (declaration.kind === 'function') {
      const node = declaration.declarationNode
      if (isFunctionValue(node) && this.functionReturnsLayerOf(model, node)) return ['layer']
      return []
    }
    if (declaration.variable === null || declaration.init === null) return []
    const unwrapped = unwrapExpression(declaration.init)
    if (
      unwrapped.type === 'Identifier' || unwrapped.type === 'MemberExpression' ||
      unwrapped.type === 'ImportExpression'
    ) {
      return []
    }
    if (unwrapped.type === 'CallExpression') {
      const verdict = this.classifyCall(model, unwrapped)
      if (
        verdict.kind === 'decision' || verdict.kind === 'machine' || verdict.kind === 'service' ||
        verdict.kind === 'table' || verdict.kind === 'layer'
      ) {
        return [verdict.kind]
      }
      return []
    }
    if (isFunctionValue(unwrapped)) {
      if (this.functionReturnsLayerOf(model, unwrapped)) return ['layer']
      return []
    }
    if (this.layerValueOf(model, declaration.init)) return ['layer']
    return []
  }

  kindsOfDeclaration(file: string, name: string): readonly BoundaryKind[] {
    const key = `${file}#${name}`
    const cached = this.kindsCache.get(key)
    if (cached !== undefined) return cached
    if (this.inProgress.has(key)) return []
    this.inProgress.add(key)
    const kinds = new Set<BoundaryKind>()
    const loaded = this.loader.loadModel(file)
    if (loaded.ok) {
      for (const declaration of loaded.model.declarationsNamed(name)) {
        for (const kind of this.declarationKinds(loaded.model, declaration)) kinds.add(kind)
      }
    }
    this.inProgress.delete(key)
    const result = [...kinds]
    this.kindsCache.set(key, result)
    return result
  }

  private staticLayerInstances(
    model: ModuleModel,
    className: string,
    declaration: TopDeclaration,
  ): readonly BoundaryInstance[] {
    const node = declaration.declarationNode
    if (node.type !== 'ClassDeclaration' && node.type !== 'ClassExpression') return []
    const instances: BoundaryInstance[] = []
    for (const element of node.body.body) {
      if (element.type === 'PropertyDefinition' && element.static && element.value !== null) {
        if (!this.layerValueOf(model, element.value)) continue
        const keyName = propertyKeyNameOf(element.key, element.computed) ?? 'layer'
        instances.push({ kind: 'layer', name: `${className}.${keyName}`, node: element.key })
      }
      if (element.type === 'MethodDefinition' && element.static && element.kind !== 'constructor') {
        if (!isFunctionValue(element.value) || !this.functionReturnsLayerOf(model, element.value)) continue
        const keyName = propertyKeyNameOf(element.key, element.computed) ?? 'layer'
        instances.push({ kind: 'layer', name: `${className}.${keyName}`, node: element.key })
      }
    }
    return instances
  }

  boundariesOf(model: ModuleModel): BoundaryScan {
    const opaque: OpaqueHit[] = []
    const direct: BoundaryInstance[] = []
    interface LayerCandidate {
      name: string
      exported: boolean
      node: Node
      refs: Set<string>
    }
    const layerCandidates = new Map<string, LayerCandidate>()
    const ownerRefs: { readonly owner: string; readonly refs: ReadonlySet<string> }[] = []

    const recordOpaque = (node: Node, verdict: CallVerdict): void => {
      if (verdict.kind === 'opaque') opaque.push({ node, detail: verdict.detail })
      if (verdict.kind === 'unresolved') {
        opaque.push({ node, detail: `cannot follow the constructor: ${verdict.specifier} needs ${verdict.detail}` })
      }
    }

    const addLayerCandidate = (declaration: TopDeclaration): void => {
      const refs = new Set(
        model.referencesOf(declaration.declarationNode).filter((name) => name !== declaration.name),
      )
      const existing = layerCandidates.get(declaration.name)
      if (existing === undefined) {
        layerCandidates.set(declaration.name, {
          name: declaration.name,
          exported: declaration.exported,
          node: declaration.idNode,
          refs,
        })
      } else {
        existing.exported = existing.exported || declaration.exported
        for (const ref of refs) existing.refs.add(ref)
      }
    }

    for (const declaration of model.topDeclarations) {
      if (declaration.kind === 'type' || declaration.kind === 'interface' || declaration.kind === 'enum') continue
      if (declaration.kind === 'class') {
        const node = declaration.declarationNode
        if (node.type === 'ClassDeclaration' || node.type === 'ClassExpression') {
          const superClass = node.superClass === null ? null : unwrapExpression(node.superClass)
          let isService = false
          if (superClass !== null && superClass.type === 'CallExpression') {
            const verdict = this.classifyCall(model, superClass)
            recordOpaque(superClass, verdict)
            if (verdict.kind === 'service') isService = true
          }
          if (isService) direct.push({ kind: 'service', name: declaration.name, node: declaration.idNode })
          const staticInstances = this.staticLayerInstances(model, declaration.name, declaration)
          for (const instance of staticInstances) direct.push(instance)
          if (staticInstances.length > 0) {
            const refs = new Set<string>()
            for (const element of node.body.body) {
              if (element.type === 'PropertyDefinition' && element.static && element.value !== null) {
                for (const ref of model.referencesOf(element.value)) if (ref !== declaration.name) refs.add(ref)
              }
              if (element.type === 'MethodDefinition' && element.static && element.kind !== 'constructor') {
                for (const ref of model.referencesOf(element.value)) if (ref !== declaration.name) refs.add(ref)
              }
            }
            ownerRefs.push({ owner: declaration.name, refs })
          }
        }
        continue
      }
      if (declaration.kind === 'function') {
        const node = declaration.declarationNode
        if (isFunctionValue(node) && this.functionReturnsLayerOf(model, node)) {
          addLayerCandidate(declaration)
        }
        continue
      }
      if (declaration.variable === null || declaration.init === null) continue
      const unwrapped = unwrapExpression(declaration.init)
      if (
        unwrapped.type === 'Identifier' || unwrapped.type === 'MemberExpression' ||
        unwrapped.type === 'ImportExpression'
      ) {
        if (this.layerValueOf(model, declaration.init)) addLayerCandidate(declaration)
        continue
      }
      if (unwrapped.type === 'CallExpression') {
        const verdict = this.classifyCall(model, unwrapped)
        recordOpaque(unwrapped, verdict)
        if (verdict.kind === 'layer') addLayerCandidate(declaration)
        else if (verdict.kind !== null && verdict.kind !== 'opaque' && verdict.kind !== 'unresolved') {
          direct.push({ kind: verdict.kind, name: declaration.name, node: declaration.idNode })
        }
        continue
      }
      if (isFunctionValue(unwrapped)) {
        if (this.functionReturnsLayerOf(model, unwrapped)) addLayerCandidate(declaration)
        continue
      }
      if (this.layerValueOf(model, declaration.init)) addLayerCandidate(declaration)
    }

    const refsOf = new Map<string, ReadonlySet<string>>()
    for (const [name, candidate] of layerCandidates) refsOf.set(name, candidate.refs)
    const reachableFrom = (start: ReadonlySet<string>): Set<string> => {
      const reached = new Set<string>()
      const queue = [...start]
      while (queue.length > 0) {
        const current = queue.pop()
        if (current === undefined || reached.has(current)) continue
        reached.add(current)
        const next = refsOf.get(current)
        if (next !== undefined) { for (const ref of next) if (!reached.has(ref)) queue.push(ref) }
      }
      return reached
    }
    const absorbed = new Set<string>()
    for (const candidate of layerCandidates.values()) {
      if (candidate.exported) continue
      for (const owner of ownerRefs) {
        if (owner.owner === candidate.name) continue
        if (reachableFrom(owner.refs).has(candidate.name)) {
          absorbed.add(candidate.name)
          break
        }
      }
      if (absorbed.has(candidate.name)) continue
      for (const other of layerCandidates.values()) {
        if (other.name === candidate.name) continue
        if (reachableFrom(other.refs).has(candidate.name)) {
          absorbed.add(candidate.name)
          break
        }
      }
    }
    const boundaries: BoundaryInstance[] = [...direct]
    for (const candidate of layerCandidates.values()) {
      if (!candidate.exported && absorbed.has(candidate.name)) continue
      boundaries.push({ kind: 'layer', name: candidate.name, node: candidate.node })
    }
    return { boundaries, opaque }
  }
}

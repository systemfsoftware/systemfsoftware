import type { Comment, Expression, Node, Program } from 'oxc-parser'
import { firstErrorPosition, memberNameOf, parseSourceFile, unwrapExpression } from './ast.js'
import { codeLineCountOf } from './codeLines.js'
import { declarationsIn, type ExportEntry, type ImportBinding, type TopDeclaration } from './module-declarations.js'
import { describeOrigin, type Origin } from './origin.js'
import { findPatternPath } from './patterns.js'
import type { Position } from './position.js'
import { lineStartsOf, positionAt } from './position.js'
import type { ResolvedModule, Resolver } from './resolve.js'
import type { Binding } from './scope.js'
import { buildScopes } from './scopes.js'

export type ModelLoad =
  | { readonly ok: true; readonly model: ModuleModel }
  | { readonly ok: false; readonly message: string; readonly offset: number | null }

export interface ModelLoader {
  readonly resolver: Resolver
  loadModel(file: string): ModelLoad
}

export class ModuleModel {
  readonly file: string
  readonly program: Program
  readonly lineStarts: readonly number[]
  readonly codeLineCount: number
  readonly topDeclarations: readonly TopDeclaration[]
  readonly imports: readonly ImportBinding[]
  readonly exports: readonly ExportEntry[]
  private readonly loader: ModelLoader
  private readonly scopes: ReturnType<typeof buildScopes>
  private readonly byName: ReadonlyMap<string, readonly TopDeclaration[]>
  private readonly exportOriginCache = new Map<string, Origin>()
  private readonly resolver: Resolver

  constructor(file: string, text: string, program: Program, comments: readonly Comment[], loader: ModelLoader) {
    this.file = file
    this.program = program
    this.lineStarts = lineStartsOf(text)
    this.codeLineCount = codeLineCountOf(text, this.lineStarts, comments, program.hashbang)
    this.loader = loader
    this.resolver = loader.resolver

    const { topDeclarations, imports, exports, importIndexByName } = declarationsIn(program)
    this.topDeclarations = topDeclarations
    this.imports = imports
    this.exports = exports
    this.scopes = buildScopes(program, importIndexByName)
    const byName = new Map<string, TopDeclaration[]>()
    for (const declaration of this.topDeclarations) {
      const list = byName.get(declaration.name)
      if (list === undefined) byName.set(declaration.name, [declaration])
      else list.push(declaration)
    }
    this.byName = byName
  }

  positionAt(offset: number): Position {
    return positionAt(this.lineStarts, offset)
  }

  bindingOf(node: Node): Binding | null {
    return this.scopes.references.get(node) ?? null
  }

  /** The declarator, function or class that binds what an identifier refers to, when that is in this file. */
  declaringNodeOf(identifier: Node): Node | null {
    const binding = this.bindingOf(identifier)
    if (binding === null || binding.kind === 'import') return null
    if (binding.kind === 'inner') return binding.declaredBy
    const declaration = this.valueDeclarationNamed(binding.name)
    return declaration === undefined ? null : declaration.variable ?? declaration.declarationNode
  }

  private valueDeclarationNamed(name: string): TopDeclaration | undefined {
    const declarations = this.byName.get(name) ?? []
    return declarations.find((declaration) => declaration.kind !== 'type' && declaration.kind !== 'interface') ??
      declarations[0]
  }

  private bindingOrigin(binding: Binding, seen: ReadonlySet<string>): Origin {
    if (binding.kind === 'import') {
      const importBinding = this.imports[binding.importIndex]
      if (importBinding === undefined) return { kind: 'unknown' }
      return this.importOrigin(importBinding, seen)
    }
    if (binding.kind === 'top') {
      const declaration = this.valueDeclarationNamed(binding.name)
      if (declaration === undefined) return { kind: 'unknown' }
      return this.declarationOrigin(declaration, seen)
    }
    if (binding.declaredBy === null) return { kind: 'unknown' }
    return this.declaredOrigin(binding.name, binding.declaredBy, seen)
  }

  private declarationOrigin(declaration: TopDeclaration, seen: ReadonlySet<string>): Origin {
    return this.declaredOrigin(declaration.name, declaration.variable ?? declaration.declarationNode, seen)
  }

  /** Where a declared name leads: through an alias or a destructuring, else to the declaration itself. */
  private declaredOrigin(name: string, node: Node, seen: ReadonlySet<string>): Origin {
    const own: Origin = { kind: 'declaration', file: this.file, name, declaration: node, path: [] }
    const key = `decl:${this.file}#${String(node.start)}#${name}`
    if (seen.has(key)) return { kind: 'opaque', detail: `alias cycle around ${name}` }
    const next = new Set(seen).add(key)
    if (node.type !== 'VariableDeclarator') return own
    const init = node.init
    if (init === null) return own
    const unwrapped = unwrapExpression(init)
    const aliasLike = unwrapped.type === 'Identifier' || unwrapped.type === 'MemberExpression' ||
      unwrapped.type === 'ImportExpression'
    if (!aliasLike) return own
    const base = this.originOfExpression(init, next)
    if (base.kind === 'unknown' || base.kind === 'external' || base.kind === 'opaque' || base.kind === 'unresolved') {
      return base
    }
    const path = findPatternPath(node.id, name, [])
    if (path === 'rest') {
      if (base.kind === 'library' || base.kind === 'module-namespace' || base.kind === 'declaration') {
        return { kind: 'opaque', detail: `rest destructuring keeps ${name} unreadable` }
      }
      return { kind: 'unknown' }
    }
    if (path === null) return base
    let origin: Origin = base
    for (const key of path.keys) {
      origin = this.appendMember(origin, key, next)
    }
    return origin
  }

  private appendMember(origin: Origin, member: string, seen: ReadonlySet<string>): Origin {
    if (origin.kind === 'library') return { ...origin, path: [...origin.path, member] }
    if (origin.kind === 'declaration') return { ...origin, path: [...origin.path, member] }
    if (origin.kind === 'module-namespace') {
      const loaded = this.loader.loadModel(origin.file)
      if (!loaded.ok) return { kind: 'opaque', detail: loaded.message }
      const resolved = loaded.model.resolveExportOrigin(member, seen)
      if (resolved.kind === 'missing') {
        // `import('./x.js').then(...)` calls the promise, not an export of the module.
        if (member === 'then' || member === 'catch' || member === 'finally') return { kind: 'unknown' }
        return { kind: 'opaque', detail: `module ${origin.file} has no readable export ${member}` }
      }
      if (resolved.kind === 'unresolved') {
        return { kind: 'opaque', detail: `hop in ${origin.file}: ${resolved.detail}` }
      }
      return resolved
    }
    if (origin.kind === 'external' || origin.kind === 'unknown') return origin
    return origin
  }

  private importOrigin(importBinding: ImportBinding, seen: ReadonlySet<string>): Origin {
    const resolved = this.resolver.resolve(importBinding.source, this.file)
    return this.originFromResolved(importBinding.source, resolved, importBinding.importedName, seen)
  }

  private originFromResolved(
    specifier: string,
    resolved: ResolvedModule,
    importedName: string | null,
    seen: ReadonlySet<string>,
  ): Origin {
    if (resolved.kind === 'library') {
      return {
        kind: 'library',
        packageName: resolved.packageName,
        subpath: resolved.subpath,
        path: importedName === null ? [] : [importedName],
      }
    }
    if (resolved.kind === 'external') return { kind: 'external', packageName: resolved.packageName }
    if (resolved.kind === 'unresolved') {
      return { kind: 'unresolved', specifier, detail: resolved.reason }
    }
    if (importedName === null) return { kind: 'module-namespace', file: resolved.file }
    const loaded = this.loader.loadModel(resolved.file)
    if (!loaded.ok) return { kind: 'opaque', detail: loaded.message }
    const origin = loaded.model.resolveExportOrigin(importedName, seen)
    if (origin.kind === 'missing') {
      return { kind: 'opaque', detail: `module ${specifier} has no export ${importedName}` }
    }
    if (origin.kind === 'unresolved') {
      return { kind: 'opaque', detail: `hop from ${specifier}: ${origin.detail}` }
    }
    return origin
  }

  originOfExpression(expression: Expression, seen: ReadonlySet<string> = new Set()): Origin {
    const node = unwrapExpression(expression)
    if (node.type === 'Identifier') {
      const binding = this.bindingOf(node)
      if (binding === null) return { kind: 'unknown' }
      return this.bindingOrigin(binding, seen)
    }
    if (node.type === 'MemberExpression') {
      const object = this.originOfExpression(node.object, seen)
      const member = memberNameOf(node)
      if (member === null) {
        if (object.kind === 'library' || object.kind === 'module-namespace') {
          return { kind: 'opaque', detail: `computed member access on ${describeOrigin(object)}` }
        }
        if (object.kind === 'opaque' || object.kind === 'unresolved') return object
        return { kind: 'unknown' }
      }
      return this.appendMember(object, member, seen)
    }
    if (node.type === 'ImportExpression') {
      const source = node.source
      if (source.type !== 'Literal' || typeof source.value !== 'string') {
        return { kind: 'opaque', detail: 'dynamic import with a non-literal specifier' }
      }
      const resolved = this.resolver.resolve(source.value, this.file)
      return this.originFromResolved(source.value, resolved, null, seen)
    }
    return { kind: 'unknown' }
  }

  resolveExportOrigin(exportName: string, seen: ReadonlySet<string> = new Set()): Origin {
    const cached = this.exportOriginCache.get(exportName)
    if (cached !== undefined) return cached
    const key = `export:${this.file}#${exportName}`
    if (seen.has(key)) return { kind: 'opaque', detail: `re-export cycle around ${exportName}` }
    const next = new Set(seen).add(key)
    const matching = this.exports.filter((entry) => entry.kind !== 'star' && entry.exportedName === exportName)
    for (const entry of matching) {
      if (entry.kind === 'local') {
        const valueDeclaration = this.valueDeclarationNamed(entry.localName)
        if (valueDeclaration !== undefined) {
          const origin = this.declarationOrigin(valueDeclaration, next)
          this.exportOriginCache.set(exportName, origin)
          return origin
        }
        const importIndex = this.imports.findIndex((candidate) => candidate.localName === entry.localName)
        const importBinding = importIndex < 0 ? undefined : this.imports[importIndex]
        if (importBinding !== undefined) {
          const origin = this.importOrigin(importBinding, next)
          this.exportOriginCache.set(exportName, origin)
          return origin
        }
        const origin: Origin = { kind: 'unknown' }
        this.exportOriginCache.set(exportName, origin)
        return origin
      }
      const resolved = this.resolver.resolve(entry.source, this.file)
      if (entry.kind === 'reexport') {
        const origin = this.originFromResolved(entry.source, resolved, entry.importedName, next)
        this.exportOriginCache.set(exportName, origin)
        return origin
      }
      if (entry.kind === 'namespace') {
        const origin: Origin = resolved.kind === 'workspace'
          ? { kind: 'module-namespace', file: resolved.file }
          : resolved.kind === 'library'
          ? { kind: 'library', packageName: resolved.packageName, subpath: resolved.subpath, path: [] }
          : resolved.kind === 'external'
          ? { kind: 'external', packageName: resolved.packageName }
          : { kind: 'unresolved', specifier: entry.source, detail: resolved.reason }
        this.exportOriginCache.set(exportName, origin)
        return origin
      }
    }
    let remembered: Origin | undefined
    for (const entry of this.exports) {
      if (entry.kind !== 'star') continue
      const resolved = this.resolver.resolve(entry.source, this.file)
      if (resolved.kind === 'library') {
        const origin: Origin = {
          kind: 'library',
          packageName: resolved.packageName,
          subpath: resolved.subpath,
          path: [exportName],
        }
        this.exportOriginCache.set(exportName, origin)
        return origin
      }
      if (resolved.kind === 'external') {
        const origin: Origin = { kind: 'external', packageName: resolved.packageName }
        this.exportOriginCache.set(exportName, origin)
        return origin
      }
      if (resolved.kind === 'unresolved') {
        remembered ??= { kind: 'unresolved', specifier: entry.source, detail: resolved.reason }
        continue
      }
      const loaded = this.loader.loadModel(resolved.file)
      if (!loaded.ok) {
        remembered ??= { kind: 'opaque', detail: loaded.message }
        continue
      }
      const origin = loaded.model.resolveExportOrigin(exportName, next)
      if (origin.kind === 'missing') continue
      if (origin.kind === 'opaque' || origin.kind === 'unresolved') {
        remembered ??= origin
        continue
      }
      this.exportOriginCache.set(exportName, origin)
      return origin
    }
    const result: Origin = remembered ?? { kind: 'missing' }
    if (result.kind !== 'missing') this.exportOriginCache.set(exportName, result)
    return result
  }
}

export const loadSourceModel = (file: string, loader: ModelLoader): ModelLoad => {
  const parsed = parseSourceFile(file)
  if (!parsed.ok) return { ok: false, message: parsed.message, offset: null }
  if (parsed.errors.length > 0) {
    const first = parsed.errors[0]
    return {
      ok: false,
      message: `cannot parse ${file}: ${first?.message ?? 'syntax error'}`,
      offset: firstErrorPosition(parsed.errors),
    }
  }
  return { ok: true, model: new ModuleModel(file, parsed.text, parsed.program, parsed.comments, loader) }
}

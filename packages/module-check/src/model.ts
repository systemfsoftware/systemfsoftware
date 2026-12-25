import type {
  CallExpression,
  ExportAllDeclaration,
  ExportDefaultDeclaration,
  Expression,
  ModuleExportName,
  Node,
  Program,
  Statement,
  StringLiteral,
  VariableDeclarator,
} from 'oxc-parser'
import { exportNameOf, firstErrorPosition, memberNameOf, parseSourceFile, unwrapExpression, walk } from './ast.js'
import type { Position } from './position.js'
import { lineStartsOf, positionAt } from './position.js'
import type { LibraryPackageName, ResolvedModule, Resolver } from './resolve.js'
import { type Binding, buildScopes } from './scopes.js'

export type Origin =
  | {
    readonly kind: 'library'
    readonly packageName: LibraryPackageName
    readonly subpath: string
    readonly path: readonly string[]
  }
  | { readonly kind: 'declaration'; readonly file: string; readonly name: string; readonly path: readonly string[] }
  | { readonly kind: 'module-namespace'; readonly file: string }
  | { readonly kind: 'external'; readonly packageName: string }
  | { readonly kind: 'unknown' }
  | { readonly kind: 'opaque'; readonly detail: string }
  | { readonly kind: 'unresolved'; readonly specifier: string; readonly detail: string }
  | { readonly kind: 'missing' }

export const describeOrigin = (origin: Origin): string => {
  switch (origin.kind) {
    case 'library':
      return `${origin.packageName}${origin.subpath === '' ? '' : `/${origin.subpath}`} ${[...origin.path].join('.')}`
    case 'declaration':
      return `declaration ${origin.name} in ${origin.file}`
    case 'module-namespace':
      return `module namespace ${origin.file}`
    case 'external':
      return `external package ${origin.packageName}`
    case 'unknown':
      return 'an unknown value'
    case 'opaque':
      return origin.detail
    case 'unresolved':
      return `unresolved import ${origin.specifier}`
    case 'missing':
      return 'a missing export'
  }
}

export type ModelLoad =
  | { readonly ok: true; readonly model: ModuleModel }
  | { readonly ok: false; readonly message: string; readonly offset: number | null }

export interface ModelLoader {
  readonly resolver: Resolver
  loadModel(file: string): ModelLoad
}

export type TopDeclKind = 'const' | 'let' | 'var' | 'function' | 'class' | 'type' | 'interface' | 'enum'

export interface TopDeclaration {
  readonly name: string
  readonly kind: TopDeclKind
  readonly exported: boolean
  readonly declarationNode: Node
  readonly variable: VariableDeclarator | null
  readonly init: Expression | null
  readonly idNode: Node
}

export interface ImportBinding {
  readonly localName: string
  readonly source: string
  readonly importedName: string | null
  readonly importKind: 'named' | 'default' | 'namespace'
  readonly sourceNode: StringLiteral
  readonly node: Node
}

export type ExportEntry =
  | {
    readonly kind: 'local'
    readonly exportedName: string
    readonly localName: string
    readonly node: Node
  }
  | {
    readonly kind: 'reexport'
    readonly exportedName: string
    readonly importedName: string
    readonly source: string
    readonly sourceNode: StringLiteral
    readonly node: Node
  }
  | {
    readonly kind: 'namespace'
    readonly exportedName: string
    readonly source: string
    readonly sourceNode: StringLiteral
    readonly node: Node
  }
  | {
    readonly kind: 'star'
    readonly source: string
    readonly sourceNode: StringLiteral
    readonly node: Node
  }

interface PatternPath {
  readonly kind: 'keys'
  readonly keys: readonly string[]
}

const findPatternPath = (pattern: Node, target: string, keys: string[]): PatternPath | 'rest' | null => {
  if (pattern.type === 'Identifier') return pattern.name === target ? { kind: 'keys', keys } : null
  if (pattern.type === 'AssignmentPattern') return findPatternPath(pattern.left, target, keys)
  if (pattern.type === 'TSParameterProperty') return findPatternPath(pattern.parameter, target, keys)
  if (pattern.type === 'RestElement') return findPatternPath(pattern.argument, target, keys)
  if (pattern.type === 'ArrayPattern') {
    for (const element of pattern.elements) {
      if (element === null) continue
      const found = findPatternPath(element, target, keys)
      if (found !== null) return found
    }
    return null
  }
  if (pattern.type === 'ObjectPattern') {
    for (const property of pattern.properties) {
      if (property.type === 'Property') {
        const key = property.computed
          ? null
          : property.key.type === 'Identifier'
          ? property.key.name
          : property.key.type === 'Literal' && typeof property.key.value === 'string'
          ? property.key.value
          : null
        const found = findPatternPath(property.value, target, key === null ? keys : [...keys, key])
        if (found !== null) return found
      } else {
        const names: string[] = []
        collectNames(property.argument, names)
        if (names.includes(target)) return 'rest'
      }
    }
  }
  return null
}

const collectNames = (pattern: Node, out: string[]): void => {
  if (pattern.type === 'Identifier') {
    out.push(pattern.name)
    return
  }
  if (pattern.type === 'ObjectPattern') {
    for (const property of pattern.properties) {
      if (property.type === 'Property') collectNames(property.value, out)
      else collectNames(property.argument, out)
    }
    return
  }
  if (pattern.type === 'ArrayPattern') {
    for (const element of pattern.elements) if (element !== null) collectNames(element, out)
    return
  }
  if (pattern.type === 'AssignmentPattern') {
    collectNames(pattern.left, out)
    return
  }
  if (pattern.type === 'RestElement') {
    collectNames(pattern.argument, out)
    return
  }
  if (pattern.type === 'TSParameterProperty') collectNames(pattern.parameter, out)
}

const findIdentifier = (pattern: Node, target: string): Node | null => {
  if (pattern.type === 'Identifier') return pattern.name === target ? pattern : null
  if (pattern.type === 'AssignmentPattern') return findIdentifier(pattern.left, target)
  if (pattern.type === 'TSParameterProperty') return findIdentifier(pattern.parameter, target)
  if (pattern.type === 'RestElement') return findIdentifier(pattern.argument, target)
  if (pattern.type === 'ObjectPattern') {
    for (const property of pattern.properties) {
      const found = property.type === 'Property'
        ? findIdentifier(property.value, target)
        : findIdentifier(property.argument, target)
      if (found !== null) return found
    }
    return null
  }
  if (pattern.type === 'ArrayPattern') {
    for (const element of pattern.elements) {
      if (element === null) continue
      const found = findIdentifier(element, target)
      if (found !== null) return found
    }
  }
  return null
}

interface RawDeclaration {
  readonly name: string
  readonly kind: TopDeclKind
  readonly declarationNode: Node
  readonly variable: VariableDeclarator | null
  readonly init: Expression | null
  readonly idNode: Node
  exported: boolean
}

const nameOfExport = (name: ModuleExportName): string => exportNameOf(name)

const declarationsOf = (
  statement: Statement | Node,
  exportNameFor: ((name: string) => string) | null,
  out: RawDeclaration[],
  exportsOut: ExportEntry[],
): void => {
  const exported = exportNameFor !== null
  if (statement.type === 'VariableDeclaration') {
    const kind: TopDeclKind = statement.kind === 'var' ? 'var' : statement.kind === 'const' ? 'const' : 'let'
    for (const declarator of statement.declarations) {
      const names: string[] = []
      collectNames(declarator.id, names)
      for (const name of names) {
        const idNode = findIdentifier(declarator.id, name) ?? declarator.id
        const declaration: RawDeclaration = {
          name,
          kind,
          declarationNode: declarator,
          variable: declarator,
          init: declarator.init,
          idNode,
          exported,
        }
        out.push(declaration)
        if (exportNameFor !== null) {
          exportsOut.push({ kind: 'local', exportedName: exportNameFor(name), localName: name, node: idNode })
        }
      }
    }
    return
  }
  if (
    statement.type === 'FunctionDeclaration' || statement.type === 'ClassDeclaration' ||
    statement.type === 'TSTypeAliasDeclaration' || statement.type === 'TSInterfaceDeclaration' ||
    statement.type === 'TSEnumDeclaration'
  ) {
    const name = statement.id?.name
    if (name === undefined) return
    const kind: TopDeclKind = statement.type === 'FunctionDeclaration'
      ? 'function'
      : statement.type === 'ClassDeclaration'
      ? 'class'
      : statement.type === 'TSTypeAliasDeclaration'
      ? 'type'
      : statement.type === 'TSInterfaceDeclaration'
      ? 'interface'
      : 'enum'
    const idNode = statement.id ?? statement
    out.push({
      name,
      kind,
      declarationNode: statement,
      variable: null,
      init: null,
      idNode,
      exported,
    })
    if (exportNameFor !== null) {
      exportsOut.push({ kind: 'local', exportedName: exportNameFor(name), localName: name, node: idNode })
    }
  }
}

export class ModuleModel {
  readonly file: string
  readonly program: Program
  readonly lineStarts: readonly number[]
  readonly topDeclarations: readonly TopDeclaration[]
  readonly imports: readonly ImportBinding[]
  readonly exports: readonly ExportEntry[]
  private readonly loader: ModelLoader
  private readonly scopes: ReturnType<typeof buildScopes>
  private readonly byName: ReadonlyMap<string, readonly TopDeclaration[]>
  private readonly exportOriginCache = new Map<string, Origin>()
  private readonly resolver: Resolver

  constructor(file: string, text: string, program: Program, loader: ModelLoader) {
    this.file = file
    this.program = program
    this.lineStarts = lineStartsOf(text)
    this.loader = loader
    this.resolver = loader.resolver

    const imports: ImportBinding[] = []
    const exports_: ExportEntry[] = []
    const rawDeclarations: RawDeclaration[] = []
    const importIndexByName = new Map<string, number>()

    for (const statement of program.body) {
      if (statement.type === 'ImportDeclaration') {
        const source = statement.source.value
        for (const specifier of statement.specifiers) {
          const importKind = specifier.type === 'ImportSpecifier'
            ? 'named'
            : specifier.type === 'ImportDefaultSpecifier'
            ? 'default'
            : 'namespace'
          const importedName = specifier.type === 'ImportSpecifier'
            ? nameOfExport(specifier.imported)
            : specifier.type === 'ImportDefaultSpecifier'
            ? 'default'
            : null
          const index = imports.length
          imports.push({
            localName: specifier.local.name,
            source,
            importedName,
            importKind,
            sourceNode: statement.source,
            node: specifier,
          })
          importIndexByName.set(specifier.local.name, index)
        }
        continue
      }
      if (statement.type === 'ExportNamedDeclaration') {
        if (statement.declaration !== null) {
          declarationsOf(statement.declaration, (name) => name, rawDeclarations, exports_)
        } else {
          for (const specifier of statement.specifiers) {
            const exportedName = nameOfExport(specifier.exported)
            const localName = nameOfExport(specifier.local)
            if (statement.source !== null) {
              if (statement.exportKind === 'type') continue
              exports_.push({
                kind: 'reexport',
                exportedName,
                importedName: localName,
                source: statement.source.value,
                sourceNode: statement.source,
                node: specifier,
              })
            } else {
              exports_.push({ kind: 'local', exportedName, localName, node: specifier })
            }
          }
        }
        continue
      }
      if (statement.type === 'ExportAllDeclaration') {
        if (statement.exportKind === 'type') continue
        const node: ExportAllDeclaration = statement
        if (statement.exported !== null) {
          exports_.push({
            kind: 'namespace',
            exportedName: nameOfExport(statement.exported),
            source: statement.source.value,
            sourceNode: statement.source,
            node,
          })
        } else {
          exports_.push({
            kind: 'star',
            source: statement.source.value,
            sourceNode: statement.source,
            node,
          })
        }
        continue
      }
      if (statement.type === 'ExportDefaultDeclaration') {
        const node: ExportDefaultDeclaration = statement
        const declaration = node.declaration
        if (
          declaration.type === 'FunctionDeclaration' || declaration.type === 'ClassDeclaration' ||
          declaration.type === 'TSInterfaceDeclaration'
        ) {
          if (declaration.id === null) {
            rawDeclarations.push({
              name: 'default',
              kind: declaration.type === 'ClassDeclaration' ? 'class' : 'function',
              declarationNode: declaration,
              variable: null,
              init: null,
              idNode: declaration,
              exported: true,
            })
            exports_.push({ kind: 'local', exportedName: 'default', localName: 'default', node: declaration })
          } else {
            declarationsOf(declaration, () => 'default', rawDeclarations, exports_)
          }
          continue
        }
        if (declaration.type === 'FunctionExpression' || declaration.type === 'ClassExpression') {
          const name = declaration.id?.name
          if (name !== undefined) {
            rawDeclarations.push({
              name,
              kind: declaration.type === 'ClassExpression' ? 'class' : 'function',
              declarationNode: declaration,
              variable: null,
              init: null,
              idNode: declaration.id ?? declaration,
              exported: true,
            })
            exports_.push({ kind: 'local', exportedName: 'default', localName: name, node: declaration })
          } else {
            rawDeclarations.push({
              name: 'default',
              kind: declaration.type === 'ClassExpression' ? 'class' : 'function',
              declarationNode: declaration,
              variable: null,
              init: null,
              idNode: declaration,
              exported: true,
            })
            exports_.push({ kind: 'local', exportedName: 'default', localName: 'default', node: declaration })
          }
          continue
        }
        if (declaration.type === 'Identifier') {
          exports_.push({ kind: 'local', exportedName: 'default', localName: declaration.name, node: declaration })
          continue
        }
        rawDeclarations.push({
          name: 'default',
          kind: 'const',
          declarationNode: declaration,
          variable: null,
          init: declaration,
          idNode: declaration,
          exported: true,
        })
        exports_.push({ kind: 'local', exportedName: 'default', localName: 'default', node: declaration })
        continue
      }
      declarationsOf(statement, null, rawDeclarations, exports_)
    }

    const exportedLocals = new Set(
      exports_.filter((entry) => entry.kind === 'local').map((entry) => entry.kind === 'local' ? entry.localName : ''),
    )
    this.topDeclarations = rawDeclarations.map((declaration) => ({
      name: declaration.name,
      kind: declaration.kind,
      exported: declaration.exported || exportedLocals.has(declaration.name),
      declarationNode: declaration.declarationNode,
      variable: declaration.variable,
      init: declaration.init,
      idNode: declaration.idNode,
    }))
    this.imports = imports
    this.exports = exports_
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

  declarationsNamed(name: string): readonly TopDeclaration[] {
    return this.byName.get(name) ?? []
  }

  private bindingOrigin(binding: Binding, seen: ReadonlySet<string>): Origin {
    if (binding.kind === 'import') {
      const importBinding = this.imports[binding.importIndex]
      if (importBinding === undefined) return { kind: 'unknown' }
      return this.importOrigin(importBinding, seen)
    }
    if (binding.kind === 'top') {
      const declarations = this.declarationsNamed(binding.name)
      const valueDeclaration = declarations.find((declaration) =>
        declaration.kind !== 'type' && declaration.kind !== 'interface'
      ) ?? declarations[0]
      if (valueDeclaration === undefined) return { kind: 'unknown' }
      return this.declarationOrigin(valueDeclaration, seen)
    }
    return { kind: 'unknown' }
  }

  private declarationOrigin(declaration: TopDeclaration, seen: ReadonlySet<string>): Origin {
    const key = `decl:${this.file}#${declaration.name}`
    if (seen.has(key)) return { kind: 'opaque', detail: `alias cycle around ${declaration.name}` }
    const next = new Set(seen).add(key)
    if (declaration.variable === null) {
      return { kind: 'declaration', file: this.file, name: declaration.name, path: [] }
    }
    const init = declaration.variable.init
    if (init === null) return { kind: 'declaration', file: this.file, name: declaration.name, path: [] }
    const unwrapped = unwrapExpression(init)
    const aliasLike = unwrapped.type === 'Identifier' || unwrapped.type === 'MemberExpression' ||
      unwrapped.type === 'ImportExpression'
    if (!aliasLike) {
      return { kind: 'declaration', file: this.file, name: declaration.name, path: [] }
    }
    const base = this.originOfExpression(init, next)
    if (base.kind === 'unknown' || base.kind === 'external' || base.kind === 'opaque' || base.kind === 'unresolved') {
      return base
    }
    const path = findPatternPath(declaration.variable.id, declaration.name, [])
    if (path === 'rest') {
      if (base.kind === 'library' || base.kind === 'module-namespace' || base.kind === 'declaration') {
        return { kind: 'opaque', detail: `rest destructuring keeps ${declaration.name} unreadable` }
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

  callRootOrigin(call: CallExpression, seen: ReadonlySet<string> = new Set()): Origin {
    let callee: Expression = unwrapExpression(call.callee)
    while (callee.type === 'CallExpression') {
      callee = unwrapExpression(callee.callee)
    }
    return this.originOfExpression(callee, seen)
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
        const declarations = this.declarationsNamed(entry.localName)
        const valueDeclaration = declarations.find((declaration) =>
          declaration.kind !== 'type' && declaration.kind !== 'interface'
        ) ?? declarations[0]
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

  referencesOf(node: Node): readonly string[] {
    const names = new Set<string>()
    walk(node, (current) => {
      if (current.type !== 'Identifier') return
      const binding = this.bindingOf(current)
      if (binding?.kind === 'top') names.add(binding.name)
    })
    return [...names]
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
  return { ok: true, model: new ModuleModel(file, parsed.text, parsed.program, loader) }
}

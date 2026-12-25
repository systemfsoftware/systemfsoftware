import type {
  ExportAllDeclaration,
  ExportDefaultDeclaration,
  Node,
  Program,
  Statement,
  StringLiteral,
  VariableDeclarator,
} from 'oxc-parser'
import { exportNameOf } from './ast.js'
import { collectNames } from './patterns.js'

export type TopDeclKind = 'const' | 'let' | 'var' | 'function' | 'class' | 'type' | 'interface' | 'enum'

export interface TopDeclaration {
  readonly name: string
  readonly kind: TopDeclKind
  readonly exported: boolean
  readonly declarationNode: Node
  readonly variable: VariableDeclarator | null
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

export interface ModuleDeclarations {
  readonly topDeclarations: readonly TopDeclaration[]
  readonly imports: readonly ImportBinding[]
  readonly exports: readonly ExportEntry[]
  /** Where each imported name stands in `imports`. */
  readonly importIndexByName: ReadonlyMap<string, number>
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
  exported: boolean
}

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
      exported,
    })
    if (exportNameFor !== null) {
      exportsOut.push({ kind: 'local', exportedName: exportNameFor(name), localName: name, node: idNode })
    }
  }
}

export const declarationsIn = (program: Program): ModuleDeclarations => {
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
          ? exportNameOf(specifier.imported)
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
          const exportedName = exportNameOf(specifier.exported)
          const localName = exportNameOf(specifier.local)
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
          exportedName: exportNameOf(statement.exported),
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
            exported: true,
          })
          exports_.push({ kind: 'local', exportedName: 'default', localName: name, node: declaration })
        } else {
          rawDeclarations.push({
            name: 'default',
            kind: declaration.type === 'ClassExpression' ? 'class' : 'function',
            declarationNode: declaration,
            variable: null,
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
  const topDeclarations = rawDeclarations.map((declaration) => ({
    name: declaration.name,
    kind: declaration.kind,
    exported: declaration.exported || exportedLocals.has(declaration.name),
    declarationNode: declaration.declarationNode,
    variable: declaration.variable,
  }))
  return { topDeclarations, imports, exports: exports_, importIndexByName }
}

import type { Node } from 'oxc-parser'
import { staticStringValue, walk } from './ast.js'
import type { ModuleModel } from './model.js'
import type { RuleContext } from './rule.js'

/** The module specifier a node imports or passes on, whatever the form. */
const importedBy = (node: Node): Node | null => {
  switch (node.type) {
    case 'ImportDeclaration':
    case 'ExportNamedDeclaration':
    case 'ExportAllDeclaration':
    case 'ImportExpression':
    case 'TSImportType':
      return node.source
    case 'TSExternalModuleReference':
      return node.expression
    default:
      return null
  }
}

/** Every specifier a file imports, and every relative string in it: `new URL('./x.ts', ...)` reads a file too. */
const specifiersIn = (model: ModuleModel): ReadonlySet<string> => {
  const specifiers = new Set<string>()
  walk(model.program, (node) => {
    const imported = staticStringValue(importedBy(node))
    if (imported !== null) specifiers.add(imported)
    const text = staticStringValue(node)
    if (text !== null && /^\.\.?\//.test(text)) specifiers.add(text)
  })
  return specifiers
}

/** The specifiers a file re-exports from, types included. */
const passedOnBy = (model: ModuleModel): readonly string[] => {
  const imports = new Map(model.imports.map((binding) => [binding.localName, binding.source]))
  return model.program.body.flatMap((statement) => {
    if (statement.type === 'ExportAllDeclaration') return [statement.source.value]
    if (statement.type !== 'ExportNamedDeclaration') return []
    if (statement.source !== null) return [statement.source.value]
    return statement.specifiers.flatMap((specifier) => {
      const source = specifier.local.type === 'Identifier' ? imports.get(specifier.local.name) : undefined
      return source === undefined ? [] : [source]
    })
  })
}

export interface Readers {
  readonly files: ReadonlyMap<string, { readonly model: ModuleModel; readonly context: RuleContext }>
  readonly readersOf: (file: string) => ReadonlySet<string>
  /** The files of the package a file re-exports from. */
  readonly passesOn: (file: string) => ReadonlySet<string>
  /** The package's file an import of `from` leads to, or `undefined` when it leaves the package. */
  readonly importedFile: (specifier: string, from: string) => string | undefined
}

export const readersIn = (programs: readonly RuleContext[]): Readers => {
  const files = new Map<string, { readonly model: ModuleModel; readonly context: RuleContext }>()
  for (const context of programs) {
    for (const model of context.files) {
      const file = context.project.resolver.fileAt(model.file) ?? model.file
      if (!files.has(file)) files.set(file, { model, context })
    }
  }
  const readers = new Map<string, Set<string>>()
  const passed = new Map<string, Set<string>>()
  const add = (to: Map<string, Set<string>>, key: string, value: string): void => {
    const values = to.get(key)
    if (values === undefined) to.set(key, new Set([value]))
    else values.add(value)
  }
  // A file two programs list may resolve one specifier differently in each, so each program is read.
  for (const { project, files: models } of programs) {
    for (const model of models) {
      const from = project.resolver.fileAt(model.file) ?? model.file
      const lead = (specifier: string): string | undefined => {
        const resolved = project.resolver.resolve(specifier, model.file)
        return resolved.kind === 'workspace' && files.has(resolved.file) && resolved.file !== from
          ? resolved.file
          : undefined
      }
      for (const specifier of specifiersIn(model)) {
        const to = lead(specifier)
        if (to !== undefined) add(readers, to, from)
      }
      for (const specifier of passedOnBy(model)) {
        const to = lead(specifier)
        if (to !== undefined) add(passed, from, to)
      }
    }
  }
  return {
    files,
    readersOf: (file) => readers.get(file) ?? new Set(),
    passesOn: (file) => passed.get(file) ?? new Set(),
    importedFile: (specifier, from) => {
      const resolved = files.get(from)?.context.project.resolver.resolve(specifier, from)
      return resolved?.kind === 'workspace' && files.has(resolved.file) ? resolved.file : undefined
    },
  }
}
